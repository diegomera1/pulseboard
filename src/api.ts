import type { Actor, RecordRow, Session } from '../shared/protocol'

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    cache: 'no-store',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(10000),
    ...options,
  })
  if (!response.ok)
    throw Error(
      response.status === 401
        ? 'Session ended. Please sign in again.'
        : 'This request could not be completed. Try again.',
    )
  return response.json()
}
export function login(persona: string) {
  return request('session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ persona }),
  })
}
export const session = () => request<Session>('session')
export const logout = (actor: Actor) =>
  request('session', { method: 'DELETE', headers: { 'X-CSRF-Token': actor.csrf } })
export async function report(actor: Actor, board: string) {
  const res = await request<{ path: string; seq: number }>(`boards/${board}/exports`, {
    method: 'POST',
    headers: { 'X-CSRF-Token': actor.csrf },
  })
  const a = document.createElement('a')
  a.href = res.path
  a.download = `pulse-${board}-${res.seq}.json`
  a.click()
  return res.seq
}
export const history = (board: string) => request<{ events: RecordRow[] }>(`boards/${board}/history`)
export function short(name: string) {
  return name
    .split(' ')
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
}
export function clock(time: number) {
  return new Date(time).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}
