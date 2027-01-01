import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import type { Member, RecordRow, Snapshot } from '../shared/protocol'
import type { Bindings, Peer, SessionInfo } from './platform'

export { BoardRoom } from './room'

const app = new Hono<{ Bindings: Bindings; Variables: { user: SessionInfo } }>()
const error = (name: string, status = 400) =>
  Response.json({ error: name }, { status, headers: { 'Cache-Control': 'no-store' } })
const hash = async (value: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('')
const listBoards = (env: Bindings, space: string) =>
  env.DB.prepare('SELECT id,name FROM boards WHERE space_id=? ORDER BY rowid')
    .bind(space)
    .all<{ id: string; name: string }>()
const roster = (env: Bindings, space: string) =>
  env.DB.prepare('SELECT id,name,role FROM members WHERE space_id=? ORDER BY rowid')
    .bind(space)
    .all<Member>()
const session = (env: Bindings, sid: string) =>
  env.DB.prepare(`SELECT m.id,m.name,m.space_id space,m.role,s.name organization,l.csrf,l.session_hash,l.expires_at expires
 FROM sessions l JOIN members m ON l.member_id=m.id JOIN spaces s ON m.space_id=s.id
 WHERE l.session_hash=? AND l.expires_at>?`)
    .bind(sid, Date.now())
    .first<SessionInfo>()

// Never trust peer or space headers from an HTTP client. Membership has to
// be valid for this board before a Durable Object ID is even constructed.
async function relay(
  env: Bindings,
  user: SessionInfo,
  board: string,
  path: 'socket' | 'revoke' | 'snapshot',
  since?: string,
) {
  const exists = await env.DB.prepare('SELECT 1 FROM boards WHERE space_id=? AND id=?')
    .bind(user.space, board)
    .first()
  if (!exists) return error('not_found', 404)
  const info: Peer = {
    board,
    space: user.space,
    id: user.id,
    session: user.session_hash,
    role: user.role,
    expires: user.expires,
    permittedOwners: (await roster(env, user.space)).results
      .filter((m) => m.role !== 'viewer')
      .map((m) => m.id),
  }
  const room = env.BOARDS.get(env.BOARDS.idFromName(`${user.space}/${board}`))
  const url = new URL(`https://pulse.internal/${path}`)
  if (since !== undefined) url.searchParams.set('since', since)
  const headers = new Headers({ 'X-Peer': JSON.stringify(info) })
  if (path === 'socket') headers.set('Upgrade', 'websocket')
  return room.fetch(url, { headers })
}
async function revoke(env: Bindings, user: SessionInfo) {
  await env.DB.prepare('DELETE FROM sessions WHERE session_hash=?').bind(user.session_hash).run()
  const list = await listBoards(env, user.space)
  await Promise.all(list.results.map((row) => relay(env, user, row.id, 'revoke')))
}
app.onError((err) => {
  console.warn(JSON.stringify({ event: 'request.failed', name: err.name }))
  return error('request_failed', 500)
})
app.use('/api/*', async (c, next) => {
  const url = new URL(c.req.url)
  if (c.env.LOCAL_DEMO !== 'enabled' || !['localhost', '127.0.0.1'].includes(url.hostname))
    return error('local_only', 403)
  if (c.req.method !== 'GET' || c.req.path.endsWith('/socket')) {
    if (c.req.header('Origin') !== url.origin) return error('origin_required', 403)
  }
  if (!c.req.path.endsWith('/socket')) c.header('Cache-Control', 'no-store')
  await next()
})
app.get('/api/health', (c) => c.json({ service: 'pulseboard', mode: 'local' }))
app.get('/api/session', async (c) => {
  const user = await session(c.env, await hash(getCookie(c, 'pulse') ?? ''))
  if (!user) {
    const personas = await c.env.DB.prepare(
      'SELECT m.name,m.id,m.role,s.name organization FROM members m JOIN spaces s ON s.id=m.space_id ORDER BY m.rowid',
    ).all()
    return c.json({ actor: null, personas: personas.results, boards: [], members: [] })
  }
  const { id, name, space, organization, role, csrf } = user
  const [members, boards] = await Promise.all([roster(c.env, space), listBoards(c.env, space)])
  return c.json({
    actor: {
      id,
      name,
      space,
      organization,
      role,
      csrf,
      generation: (await hash(`tab:${user.session_hash}`)).slice(0, 24),
    },
    members: members.results,
    boards: boards.results,
    personas: [],
  })
})
app.post('/api/session', async (c) => {
  const body = z
    .strictObject({ persona: z.string().max(32) })
    .safeParse(await c.req.json().catch(() => null))
  if (!body.success) return error('invalid_input', 422)
  const member = await c.env.DB.prepare('SELECT id FROM members WHERE id=?')
    .bind(body.data.persona)
    .first<{ id: string }>()
  if (!member) return error('not_found', 404)
  const old = await session(c.env, await hash(getCookie(c, 'pulse') ?? ''))
  if (old) return error('sign_out_first', 409)
  const token = crypto.randomUUID() + crypto.randomUUID()
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(Date.now()),
    c.env.DB.prepare('INSERT INTO sessions VALUES (?,?,?,?)').bind(
      await hash(token),
      member.id,
      crypto.randomUUID(),
      Date.now() + 8 * 3600_000,
    ),
  ])
  setCookie(c, 'pulse', token, { path: '/', httpOnly: true, sameSite: 'Strict', maxAge: 28800 })
  return c.json({ ok: true })
})

app.use('/api/*', async (c, next) => {
  const user = await session(c.env, await hash(getCookie(c, 'pulse') ?? ''))
  if (!user) return error('session_required', 401)
  if (c.req.method !== 'GET' && user.csrf !== c.req.header('X-CSRF-Token'))
    return error('invalid_csrf', 403)
  c.set('user', user)
  await next()
})

app.delete('/api/session', async (c) => {
  await revoke(c.env, c.get('user'))
  deleteCookie(c, 'pulse', { path: '/' })
  return c.json({ ok: true })
})
app.get('/api/boards/:id/socket', async (c) => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') return error('upgrade_required', 426)
  return relay(c.env, c.get('user'), c.req.param('id'), 'socket', c.req.query('since'))
})
app.get('/api/boards/:id/snapshot', (c) => relay(c.env, c.get('user'), c.req.param('id'), 'snapshot'))
app.get('/api/boards/:id/history', async (c) => {
  const actor = c.get('user')
  const key = c.req.param('id')
  const exists = await c.env.DB.prepare('SELECT 1 FROM boards WHERE space_id=? AND id=?')
    .bind(actor.space, key)
    .first()
  if (!exists) return error('not_found', 404)
  const entries =
    await c.env.DB.prepare(`SELECT seq, actor_id actor,operation,title,state,at,space_id space,board_id board
 FROM activity WHERE space_id=? AND board_id=? ORDER BY seq DESC LIMIT 150`)
      .bind(actor.space, key)
      .all<RecordRow>()
  return c.json({ events: entries.results })
})
app.post('/api/boards/:id/exports', async (c) => {
  const actor = c.get('user')
  const board = c.req.param('id')
  if (actor.role !== 'owner') return error('owner_required', 403)
  const response = await relay(c.env, actor, board, 'snapshot')
  if (!response.ok) return response
  const snapshot = await response.json<Snapshot>()
  const id = crypto.randomUUID()
  const stamp = Date.now()
  const key = `${actor.space}/${board}/${id}.json`
  await c.env.REPORTS.put(
    key,
    JSON.stringify({ board, workspace: actor.organization, created: stamp, ...snapshot }, null, 2),
  )
  await c.env.DB.prepare('INSERT INTO exports VALUES(?,?,?,?,?,?)')
    .bind(id, actor.space, board, actor.id, snapshot.seq, stamp)
    .run()
  return c.json({ id, seq: snapshot.seq, path: `/api/boards/${board}/exports/${id}` }, 201)
})
app.get('/api/boards/:id/exports/:key', async (c) => {
  const actor = c.get('user')
  const board = c.req.param('id'),
    key = c.req.param('key')
  if (actor.role !== 'owner') return error('owner_required', 403)
  const row = await c.env.DB.prepare('SELECT seq FROM exports WHERE id=? AND space_id=? AND board_id=?')
    .bind(key, actor.space, board)
    .first<{ seq: number }>()
  if (!row) return error('not_found', 404)
  const blob = await c.env.REPORTS.get(`${actor.space}/${board}/${key}.json`)
  if (!blob) return error('not_found', 404)
  return new Response(blob.body, {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="pulse-${board}-${row.seq}.json"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})
app.notFound(() => error('not_found', 404))

export default {
  fetch: app.fetch,
  async queue(batch: MessageBatch<RecordRow>, env: Bindings) {
    await env.DB.batch(
      batch.messages.map(({ body: r }) =>
        env.DB.prepare(
          'INSERT INTO activity(space_id,board_id,seq,actor_id,operation,title,state,at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(board_id,seq) DO NOTHING',
        ).bind(r.space, r.board, r.seq, r.actor, r.operation, r.title, r.state, r.at),
      ),
    )
    batch.ackAll()
  },
} satisfies ExportedHandler<Bindings, RecordRow>
