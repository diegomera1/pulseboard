import { DurableObject } from 'cloudflare:workers'
import {
  type Card,
  command,
  type Frame,
  type RecordRow,
  type Save,
  type Snapshot,
  type Update,
} from '../shared/protocol'
import { initial } from './examples'
import type { Bindings, Peer } from './platform'

type Committed = { seq: number; event?: Update }
type Rejection = { error: string; current?: Card }
const deltaLimit = 120

export class BoardRoom extends DurableObject<Bindings> {
  private sql: SqlStorage
  constructor(ctx: DurableObjectState, env: Bindings) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec(`CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY,num INTEGER NOT NULL UNIQUE,body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL UNIQUE, actor TEXT NOT NULL,
    payload TEXT NOT NULL, body TEXT NOT NULL, board TEXT NOT NULL, space TEXT NOT NULL, queued INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS pending_events ON events(queued,seq);
  CREATE TABLE IF NOT EXISTS identity (singleton INTEGER PRIMARY KEY CHECK(singleton=1), board TEXT,space TEXT);`)
  }

  private boot(space: string, board: string) {
    const current = this.sql
      .exec<{ space: string; board: string }>('SELECT space,board FROM identity')
      .toArray()[0]
    if (current) {
      if (current.space !== space || current.board !== board) throw Error('board_mismatch')
      return
    }
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO identity VALUES(1,?,?)', board, space)
      for (const item of initial(board))
        this.sql.exec('INSERT INTO cards VALUES(?,?,?)', item.id, item.number, JSON.stringify(item))
    })
  }
  private sequence() {
    return this.sql.exec<{ seq: number }>('SELECT COALESCE(MAX(seq),0) seq FROM events').one().seq
  }
  private snapshot(): Snapshot {
    return {
      seq: this.sequence(),
      cards: this.sql
        .exec<{ body: string }>('SELECT body FROM cards ORDER BY num')
        .toArray()
        .map((x) => JSON.parse(x.body) as Card),
    }
  }
  private sync(since: number): Frame {
    const seq = this.sequence()
    if (!Number.isSafeInteger(since) || since < 0 || since > seq || seq - since > deltaLimit)
      return { type: 'snapshot', ...this.snapshot() }
    const events = this.sql
      .exec<{ body: string }>('SELECT body FROM events WHERE seq>? ORDER BY seq', since)
      .toArray()
      .map((row) => JSON.parse(row.body) as Update)
    return { type: 'delta', seq, events }
  }
  private send(conn: WebSocket, packet: Frame) {
    try {
      conn.send(JSON.stringify(packet))
    } catch {
      this.close(conn)
    }
  }
  private close(conn: WebSocket) {
    try {
      conn.close(4001, 'Session ended')
    } catch {
      /* Socket already closed. */
    }
  }
  private active(exclude?: WebSocket) {
    return this.ctx.getWebSockets().filter((ws) => {
      if (ws === exclude || ws.readyState !== 1) return false
      const actor = ws.deserializeAttachment() as Peer | null
      if (!actor || actor.expires <= Date.now()) {
        this.close(ws)
        return false
      }
      return true
    })
  }
  private presence(exclude?: WebSocket) {
    const counts = new Map<string, number>()
    const sockets = this.active(exclude)
    for (const socket of sockets) {
      const { id } = socket.deserializeAttachment() as Peer
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    const members = Array.from(counts, ([id, connections]) => ({ id, connections }))
    for (const ws of sockets) this.send(ws, { type: 'presence', members })
  }

  override async fetch(req: Request): Promise<Response> {
    // Only the front Worker owns the binding. It constructs fresh headers
    // after session, origin and board membership checks.
    const peer: Peer = JSON.parse(req.headers.get('X-Peer') ?? 'null')
    if (!peer?.id || !peer.board || !peer.space) return new Response(null, { status: 403 })
    this.boot(peer.space, peer.board)
    const url = new URL(req.url)
    if (url.pathname === '/revoke') {
      for (const ws of this.ctx.getWebSockets()) {
        if ((ws.deserializeAttachment() as Peer)?.session === peer.session) this.close(ws)
      }
      this.presence()
      return new Response(null, { status: 204 })
    }
    if (peer.expires <= Date.now()) return new Response(null, { status: 401 })
    this.ctx.waitUntil(this.schedule())
    if (url.pathname === '/snapshot')
      return Response.json(this.snapshot(), { headers: { 'Cache-Control': 'no-store' } })
    if (url.pathname !== '/socket' || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response(null, { status: 426 })
    if (this.ctx.getWebSockets().length >= 100)
      return new Response('Room at demo capacity', { status: 503 })
    const pair = new WebSocketPair()
    const [client, server] = [pair[0], pair[1]]
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment(peer)
    this.send(server, this.sync(Number(url.searchParams.get('since') ?? '-1')))
    this.presence()
    return new Response(null, { status: 101, webSocket: client })
  }

  // No await between reading the expected version, committing and publishing
  // the update. The room is the only writer for this board.
  private save(actor: Peer, input: Save): Committed | Rejection {
    const body = JSON.stringify(input)
    return this.ctx.storage.transactionSync(() => {
      const previous = this.sql
        .exec<{ seq: number; actor: string; payload: string }>(
          'SELECT seq,actor,payload FROM events WHERE op=?',
          input.op,
        )
        .toArray()[0]
      if (previous)
        return previous.actor === actor.id && previous.payload === body
          ? { seq: previous.seq }
          : { error: 'op_reused' }
      if (input.card.owner && !actor.permittedOwners.includes(input.card.owner))
        return { error: 'invalid_owner' }
      const existing = this.sql
        .exec<{ body: string }>('SELECT body FROM cards WHERE id=?', input.id)
        .toArray()[0]
      const current = existing ? (JSON.parse(existing.body) as Card) : undefined
      if ((current?.version ?? 0) !== input.expected) return { error: 'version_conflict', current }
      const num =
        current?.number ??
        this.sql.exec<{ n: number }>('SELECT COALESCE(MAX(num),100)+1 AS n FROM cards').one().n
      if (!current && num > 600) return { error: 'capacity' }
      const card: Card = {
        ...input.card,
        id: input.id,
        version: input.expected + 1,
        number: num,
        updated: Date.now(),
      }
      const event: Update = {
        seq: this.sequence() + 1,
        actor: actor.id,
        op: input.op,
        at: card.updated,
        card,
        kind: !current ? 'created' : current.status === card.status ? 'updated' : 'moved',
      }
      this.sql.exec(
        'INSERT INTO cards VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',
        card.id,
        card.number,
        JSON.stringify(card),
      )
      this.sql.exec(
        'INSERT INTO events(seq,op,actor,payload,body,board,space) VALUES(?,?,?,?,?,?,?)',
        event.seq,
        input.op,
        actor.id,
        body,
        JSON.stringify(event),
        actor.board,
        actor.space,
      )
      return { seq: event.seq, event }
    })
  }
  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const actor = ws.deserializeAttachment() as Peer | null
    if (!actor || actor.expires <= Date.now()) {
      this.close(ws)
      return
    }
    if (raw === 'ping') {
      this.send(ws, { type: 'pong' })
      return
    }
    if (typeof raw !== 'string' || raw.length > 4096) {
      this.send(ws, { type: 'reject', op: '', code: 'invalid_frame' })
      return
    }
    let value: unknown
    try {
      value = JSON.parse(raw)
    } catch {
      this.send(ws, { type: 'reject', op: '', code: 'invalid_json' })
      return
    }
    const parsed = command.safeParse(value)
    if (!parsed.success) {
      this.send(ws, { type: 'reject', op: '', code: 'invalid_command' })
      return
    }
    const input = parsed.data
    if (actor.role === 'viewer') {
      this.send(ws, { type: 'reject', op: input.op, code: 'read_only' })
      return
    }
    const result = this.save(actor, input)
    if ('error' in result) {
      this.send(ws, { type: 'reject', op: input.op, code: result.error, current: result.current })
      return
    }
    if (result.event) {
      for (const client of this.active()) this.send(client, { type: 'event', event: result.event })
      this.ctx.waitUntil(this.schedule())
    }
    this.send(ws, { type: 'ack', op: input.op, seq: result.seq, replay: !result.event })
  }

  override async webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code === 1000 ? 1000 : 1001, 'Closed')
    } catch {
      /* hibernation runtime already closed it */
    }
    this.presence(ws)
  }
  override async webSocketError(ws: WebSocket) {
    this.close(ws)
    this.presence(ws)
  }
  private async schedule() {
    const needed = this.sql.exec('SELECT seq FROM events WHERE queued=0 LIMIT 1').toArray().length > 0
    if (needed && (await this.ctx.storage.getAlarm()) === null)
      await this.ctx.storage.setAlarm(Date.now() + 250)
  }
  override async alarm() {
    const rows = this.sql
      .exec<{ seq: number; body: string; space: string; board: string }>(
        'SELECT seq,body,space,board FROM events WHERE queued=0 ORDER BY seq LIMIT 40',
      )
      .toArray()
    if (!rows.length) return
    const messages = rows.map((row) => {
      const e = JSON.parse(row.body) as Update
      const body: RecordRow = {
        seq: e.seq,
        actor: e.actor,
        operation: e.kind,
        state: e.card.status,
        title: e.card.title,
        space: row.space,
        board: row.board,
        at: e.at,
      }
      return { body }
    })
    try {
      await this.env.LOG.sendBatch(messages)
      const end = rows.at(-1)
      if (end) this.sql.exec('UPDATE events SET queued=1 WHERE seq<=? AND queued=0', end.seq)
      await this.schedule()
    } catch {
      await this.ctx.storage.setAlarm(Date.now() + 10_000)
    }
  }
}
