import { writable } from 'svelte/store'
import {
  type Actor,
  asDraft,
  type Card,
  type Draft,
  type Frame,
  fold,
  reconcile,
  type Save,
  type Snapshot,
  save,
} from '../shared/protocol'

export type ConnectionState = 'connecting' | 'live' | 'paused' | 'offline' | 'revoked'
export type Conflict = { draft: Save; current: Card; reason: string }
interface Local {
  snapshot: Snapshot
  known: boolean
  pending: Save[]
  conflicts: Conflict[]
}
export type State = Local & {
  connection: ConnectionState
  members: { id: string; connections: number }[]
  problem: string
  lastSync: 'snapshot' | 'delta' | null
}
const prefix = 'pulse:demo:v1:'
export function clearBoards() {
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith(prefix)) sessionStorage.removeItem(key)
}
export function preview(state: Local): Card[] {
  const projected = state.snapshot.cards.filter(
    (card) => !state.pending.some((entry) => entry.id === card.id),
  )
  for (const op of state.pending) {
    const card = state.snapshot.cards.find((c) => c.id === op.id)
    projected.push({
      ...op.card,
      id: op.id,
      version: op.expected,
      number: card?.number ?? 0,
      updated: card?.updated ?? 0,
    })
  }
  return projected.sort((a, b) => a.number - b.number)
}

export function connect(actor: Actor, board: string, onRevoked: () => void) {
  const key = `${prefix + actor.space}:${actor.id}:${board}`
  const empty: Local = { snapshot: { seq: 0, cards: [] }, known: false, pending: [], conflicts: [] }
  let initial = empty
  try {
    const cached = sessionStorage.getItem(key)
    if (cached) initial = JSON.parse(cached) as Local
  } catch {
    initial = empty
  }
  let current: State = { ...initial, members: [], connection: 'connecting', problem: '', lastSync: null }
  const store = writable(current)
  let socket: WebSocket | null = null
  let retry: number | undefined
  let heartbeat: number | undefined
  let attempts = 0
  let paused = false
  let ended = false
  let lastPong = 0

  function patch(values: Partial<State>, persist = false) {
    current = { ...current, ...values }
    if (persist) {
      const { snapshot, pending, conflicts, known } = current
      try {
        sessionStorage.setItem(key, JSON.stringify({ snapshot, pending, conflicts, known }))
      } catch {
        current.problem = 'Tab storage unavailable. Keep this tab open while syncing.'
      }
    }
    store.set(current)
  }
  function transmit(message: Save) {
    if (current.connection === 'live' && socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify(message))
  }
  function disconnect() {
    window.clearTimeout(retry)
    window.clearInterval(heartbeat)
    const old = socket
    socket = null
    old?.close(1000, 'Leaving room')
  }
  function revoke() {
    ended = true
    disconnect()
    clearBoards()
    patch({ ...empty, connection: 'revoked', members: [] })
    onRevoked()
  }
  function reconnect() {
    if (ended || paused) return
    disconnect()
    patch({ connection: 'offline', members: [] })
    const delay = Math.min(6500, 300 * 2 ** Math.min(attempts++, 6))
    retry = window.setTimeout(open, delay + Math.floor(Math.random() * 220))
  }
  function process(frame: Frame) {
    switch (frame.type) {
      case 'snapshot':
      case 'delta': {
        const snapshot = reconcile(current.snapshot, frame)
        attempts = 0
        patch({ snapshot, known: true, lastSync: frame.type, connection: 'live' }, true)
        for (const operation of current.pending) transmit(operation)
        break
      }
      case 'event':
        patch({ snapshot: fold(current.snapshot, frame.event) }, true)
        break
      case 'presence':
        patch({ members: frame.members })
        break
      case 'pong':
        lastPong = Date.now()
        break
      case 'ack':
        if (frame.seq > current.snapshot.seq) throw Error('out_of_order_ack')
        patch({ pending: current.pending.filter((p) => p.op !== frame.op) }, true)
        break
      case 'reject': {
        const pending = current.pending.find((p) => p.op === frame.op)
        const rest = current.pending.filter((p) => p.op !== frame.op)
        if (pending && frame.code === 'version_conflict' && frame.current) {
          patch(
            {
              pending: rest,
              conflicts: [
                ...current.conflicts,
                { draft: pending, current: frame.current, reason: frame.code },
              ],
            },
            true,
          )
        } else {
          patch({ pending: rest, problem: `Change rejected: ${frame.code.replaceAll('_', ' ')}` }, true)
        }
        break
      }
    }
  }
  function open() {
    if (ended || paused) return
    disconnect()
    if (!navigator.onLine) {
      patch({ connection: 'offline', members: [] })
      return
    }
    patch({ connection: 'connecting' })
    const url = new URL(`/api/boards/${board}/socket`, location.origin)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    if (current.known) url.searchParams.set('since', String(current.snapshot.seq))
    const ws = new WebSocket(url)
    socket = ws
    ws.onopen = () => {
      if (ws !== socket) return
      lastPong = Date.now()
      heartbeat = window.setInterval(() => {
        if (ws !== socket || ws.readyState !== WebSocket.OPEN) return
        if (Date.now() - lastPong > 45000) reconnect()
        else ws.send('ping')
      }, 15000)
    }
    ws.onmessage = (e) => {
      if (ws !== socket) return
      try {
        process(JSON.parse(e.data) as Frame)
      } catch {
        patch({ known: false }, true)
        reconnect()
      }
    }
    ws.onclose = async (e) => {
      if (ws !== socket) return
      window.clearInterval(heartbeat)
      if (e.code === 4001) {
        revoke()
        return
      }
      if (e.code === 1006) {
        try {
          const s = await fetch('/api/session', { cache: 'no-store', signal: AbortSignal.timeout(2500) })
          const data = await s.json()
          if (ws !== socket) return
          if (data.actor?.id !== actor.id) {
            revoke()
            return
          }
        } catch {
          /* transient connectivity */
        }
      }
      if (ws === socket) reconnect()
    }
  }
  function networkDown() {
    if (ended || paused) return
    disconnect()
    patch({ connection: 'offline', members: [] })
  }
  function queue(id: string, expected: number, card: Draft) {
    if (
      actor.role === 'viewer' ||
      ended ||
      current.pending.some((p) => p.id === id) ||
      current.conflicts.some((p) => p.draft.id === id)
    )
      return false
    const cmd = save(id, expected, card)
    patch({ pending: [...current.pending, cmd] }, true)
    transmit(cmd)
    return true
  }
  function resolve(item: Conflict, keepMine: boolean) {
    const rest = current.conflicts.filter((c) => c.draft.op !== item.draft.op)
    if (keepMine) {
      const latest = current.snapshot.cards.find((c) => c.id === item.draft.id)
      if (!latest || latest.version !== item.current.version) {
        patch({ conflicts: [...rest, { ...item, current: latest ?? item.current }] }, true)
        return
      }
      const next = save(latest.id, latest.version, asDraft({ ...latest, ...item.draft.card }))
      patch({ conflicts: rest, pending: [...current.pending, next] }, true)
      transmit(next)
    } else patch({ conflicts: rest }, true)
  }
  function start() {
    window.addEventListener('offline', networkDown)
    window.addEventListener('online', open)
    open()
    return () => {
      ended = true
      window.removeEventListener('offline', networkDown)
      window.removeEventListener('online', open)
      disconnect()
    }
  }
  function toggle() {
    paused = !paused
    if (paused) {
      disconnect()
      patch({ connection: 'paused', members: [] })
    } else open()
  }
  return {
    subscribe: store.subscribe,
    start,
    toggle,
    queue,
    resolve,
    retry: open,
    clear: () => patch({ problem: '' }),
  }
}
