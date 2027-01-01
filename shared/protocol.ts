import { z } from 'zod'
export const stages = ['queued', 'active', 'blocked', 'done'] as const
export const channels = ['Audio', 'Video', 'Stage', 'Production'] as const
export const priorities = ['low', 'normal', 'urgent'] as const
export type Stage = (typeof stages)[number]
export const stageName: Record<Stage, string> = {
  queued: 'Queued',
  active: 'In progress',
  blocked: 'Blocked',
  done: 'Done',
}
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
export const fields = z.strictObject({
  title: z.string().trim().min(3).max(100),
  detail: z.string().trim().max(700),
  status: z.enum(stages),
  channel: z.enum(channels),
  priority: z.enum(priorities),
  owner: identifier.nullable(),
})
export const command = z.strictObject({
  type: z.literal('save'),
  op: z.uuid(),
  id: identifier,
  expected: z.number().int().nonnegative(),
  card: fields,
})
export type Save = z.infer<typeof command>
export type Draft = z.infer<typeof fields>
export type Member = { id: string; name: string; role: 'owner' | 'editor' | 'viewer' }
export type Actor = Member & { space: string; organization: string; csrf: string; generation: string }
export type Session = {
  actor: Actor | null
  members: Member[]
  boards: { id: string; name: string }[]
  personas: (Member & { organization: string })[]
}
export type Card = Draft & { id: string; version: number; number: number; updated: number }
export type Update = {
  seq: number
  op: string
  actor: string
  at: number
  kind: 'created' | 'updated' | 'moved'
  card: Card
}
export type RecordRow = {
  seq: number
  actor: string
  at: number
  operation: string
  state: Stage
  title: string
  space: string
  board: string
}
export type Snapshot = { seq: number; cards: Card[] }
export type Sync = ({ type: 'snapshot' } & Snapshot) | { type: 'delta'; seq: number; events: Update[] }
export type Frame =
  | Sync
  | { type: 'event'; event: Update }
  | { type: 'ack'; op: string; seq: number; replay: boolean }
  | { type: 'reject'; op: string; code: string; current?: Card }
  | { type: 'presence'; members: { id: string; connections: number }[] }
  | { type: 'pong' }

// Single source of truth for browser and Node protocol tests.
export function fold(previous: Snapshot, event: Update): Snapshot {
  if (event.seq <= previous.seq) return previous
  if (event.seq !== previous.seq + 1) throw new Error('sequence_gap')
  return {
    seq: event.seq,
    cards: [...previous.cards.filter((c) => c.id !== event.card.id), event.card].sort(
      (a, b) => a.number - b.number,
    ),
  }
}
export function reconcile(previous: Snapshot, packet: Sync): Snapshot {
  if (packet.type === 'snapshot') return { seq: packet.seq, cards: packet.cards }
  const next = packet.events.reduce(fold, previous)
  if (next.seq !== packet.seq) throw new Error('sequence_gap')
  return next
}
export function asDraft(item: Card): Draft {
  const { title, detail, status, channel, priority, owner } = item
  return { title, detail, status, channel, priority, owner }
}
export function save(id: string, expected: number, card: Draft): Save {
  return { type: 'save', op: crypto.randomUUID(), id, expected, card }
}
