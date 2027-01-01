import { expect, it } from 'vitest'
import { asDraft, command, fold, reconcile, save, type Update } from '../shared/protocol'
import { preview } from '../src/connection'
import { initial } from '../worker/examples'

const first = { cards: initial('studio'), seq: 0 }
const sample = first.cards[0]
if (!sample) throw Error('Missing example')
const move: Update = {
  kind: 'moved',
  actor: 'ivy',
  at: 1,
  op: crypto.randomUUID(),
  seq: 1,
  card: { ...sample, version: 2, status: 'done' },
}
it('folds a move exactly once and detects a missing sequence', () => {
  const state = fold(first, move)
  expect(state.seq).toBe(1)
  expect(fold(state, move)).toBe(state)
  expect(state.cards).toHaveLength(first.cards.length)
  expect(state.cards[0]?.status).toBe('done')
  expect(() => fold(first, { ...move, seq: 3 })).toThrow('sequence_gap')
})
it('accepts an absolute snapshot after a large gap but rejects incomplete deltas', () => {
  const state = reconcile(first, { type: 'snapshot', seq: 200, cards: [move.card] })
  expect(state.cards).toEqual([move.card])
  expect(() => reconcile(state, { type: 'delta', events: [], seq: 201 })).toThrow('sequence_gap')
})
it('shows an offline draft without changing authoritative state', () => {
  const pending = save(sample.id, sample.version, asDraft(move.card))
  const cards = preview({ known: true, snapshot: first, pending: [pending], conflicts: [] })
  expect(first.cards[0]?.status).toBe('queued')
  expect(cards[0]?.status).toBe('done')
  expect(cards).toHaveLength(first.cards.length)
})
it('rejects malformed commands and client-supplied scope', () => {
  const valid = save(sample.id, sample.version, asDraft(move.card))
  expect(command.safeParse(valid).success).toBe(true)
  expect(command.safeParse({ ...valid, space: 'other' }).success).toBe(false)
  expect(command.safeParse({ ...valid, expected: -2 }).success).toBe(false)
  expect(command.safeParse({ ...valid, card: { ...valid.card, title: ' ' } }).success).toBe(false)
})
