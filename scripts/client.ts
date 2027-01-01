import { WebSocket } from 'ws'
import { type Actor, type Frame, fold, reconcile, type Save, type Snapshot } from '../shared/protocol.ts'

export type Identity = { cookie: string; actor: Actor; origin: string }
export async function login(origin: string, id: string): Promise<Identity> {
  const created = await fetch(`${origin}/api/session`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ persona: id }),
  })
  if (!created.ok) throw Error(`Login failed: ${created.status}`)
  const cookie = created.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) throw Error('No session')
  const active = await fetch(`${origin}/api/session`, { headers: { Cookie: cookie } })
  const { actor } = (await active.json()) as { actor: Actor }
  return { cookie, actor, origin }
}
export async function api(user: Identity, path: string, method = 'GET') {
  return fetch(`${user.origin}/api/${path}`, {
    headers: { Cookie: user.cookie, Origin: user.origin, 'X-CSRF-Token': user.actor.csrf },
    method,
  })
}

export class PeerClient {
  identity: Identity
  board: string
  state: Snapshot = { seq: 0, cards: [] }
  ws?: WebSocket
  syncMode: 'delta' | 'snapshot' | null = null
  presences: { id: string; connections: number }[] = []
  private buffered: Frame[] = []
  private error: Error | null = null
  constructor(identity: Identity, board: string) {
    this.identity = identity
    this.board = board
  }
  async connect(since?: number, origin = this.identity.origin) {
    const url = new URL(`/api/boards/${this.board}/socket`, this.identity.origin)
    url.protocol = 'ws:'
    if (since !== undefined) url.searchParams.set('since', String(since))
    this.buffered = []
    this.error = null
    this.syncMode = null
    const socket = new WebSocket(url, {
      headers: { origin, Cookie: this.identity.cookie },
      handshakeTimeout: 8000,
    })
    this.ws = socket
    socket.on('error', (e) => {
      if (this.ws === socket) this.error = e
    })
    socket.on('message', (data) => {
      if (this.ws !== socket) return
      const frame = JSON.parse(data.toString()) as Frame
      try {
        if (frame.type === 'snapshot' || frame.type === 'delta') {
          this.state = reconcile(this.state, frame)
          this.syncMode = frame.type
        } else if (frame.type === 'event') this.state = fold(this.state, frame.event)
        else if (frame.type === 'presence') this.presences = frame.members
        else this.buffered.push(frame)
      } catch (error) {
        this.error = error instanceof Error ? error : Error('Protocol mismatch')
      }
    })
    await this.until(() => !!this.syncMode)
  }
  async until(check: () => boolean, limit = 10000) {
    const start = performance.now()
    while (!check()) {
      if (this.error) throw this.error
      if (performance.now() - start > limit) throw Error('Timed out waiting for board state')
      await new Promise((resolve) => setTimeout(resolve, 3))
    }
  }
  async submit(input: Save) {
    const frame = await this.raw(JSON.stringify(input))
    if (frame.type !== 'ack' && frame.type !== 'reject') throw Error('Unexpected reply')
    return frame
  }
  async raw(payload: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) throw Error('Disconnected')
    this.ws.send(payload)
    await this.until(() => this.buffered.length > 0)
    const frame = this.buffered.shift()
    if (!frame) throw Error('Missing response')
    return frame
  }
  async stop() {
    const ws = this.ws
    if (!ws || ws.readyState === WebSocket.CLOSED) return
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        ws.terminate()
        resolve()
      }, 1000)
      ws.once('close', () => {
        clearTimeout(timer)
        resolve()
      })
      ws.close(1000, 'Test client finished')
    })
  }
}
