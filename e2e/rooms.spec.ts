import { expect, test } from '@playwright/test'
import { api, login, PeerClient } from '../scripts/client.ts'
import { asDraft, type Snapshot, save } from '../shared/protocol'

const origin = 'http://127.0.0.1:6414'
let sockets: PeerClient[] = []
async function join(id: string, board = 'studio', connect = true) {
  const peer = new PeerClient(await login(origin, id), board)
  sockets.push(peer)
  if (connect) await peer.connect()
  return peer
}
test.afterEach(async () => {
  await Promise.all(sockets.map((p) => p.stop()))
  sockets = []
})

test('two writers collide, one conflict is visible and a repeated command is acknowledged once', async () => {
  const a = await join('ivy'),
    b = await join('luca'),
    watch = await join('noel')
  await a.until(() => a.presences.length >= 3)
  const startSeq = a.state.seq
  const card = a.state.cards[0]
  if (!card) throw Error('Missing example')
  const draft = asDraft(card)
  const one = save(card.id, card.version, { ...draft, title: 'Operator A update' })
  const two = save(card.id, card.version, { ...draft, title: 'Operator B update' })
  const [r1, r2] = await Promise.all([a.submit(one), b.submit(two)])
  expect([r1.type, r2.type].sort()).toEqual(['ack', 'reject'])
  const rejected = r1.type === 'reject' ? r1 : r2
  expect(rejected).toMatchObject({ code: 'version_conflict', current: { version: card.version + 1 } })
  const [winner, packet] = r1.type === 'ack' ? ([a, one] as const) : ([b, two] as const)
  expect(await winner.submit(packet)).toMatchObject({ type: 'ack', replay: true })
  expect(await winner.submit({ ...packet, card: { ...draft, title: 'Changed payload' } })).toMatchObject(
    { code: 'op_reused' },
  )
  expect(await watch.submit(packet)).toMatchObject({ code: 'read_only' })
  await watch.until(() => watch.state.seq === a.state.seq)
  expect(a.state).toEqual(b.state)
  expect(a.state).toEqual(watch.state)
  expect(a.state.seq).toBe(startSeq + 1)
  const committed = (await (await api(a.identity, 'boards/studio/snapshot')).json()) as Snapshot
  expect(committed).toEqual(a.state)
})

test('reconnect gets only missing events and queued activity reaches D1', async () => {
  const p = await join('ivy', 'festival')
  const follower = await join('pia', 'festival')
  await follower.stop()
  const source = p.state.cards[0]
  if (!source) throw Error('missing card')
  const add = save(crypto.randomUUID(), 0, { ...asDraft(source), title: 'Sync this new item' })
  const first = await p.submit(add)
  expect(first.type).toBe('ack')
  await follower.connect(follower.state.seq)
  expect(follower.syncMode).toBe('delta')
  expect(follower.state).toEqual(p.state)
  await expect
    .poll(async () => (await (await api(p.identity, 'boards/festival/history')).json()).events[0]?.seq, {
      timeout: 14000,
    })
    .toBe(p.state.seq)
  const snap = (await (await api(p.identity, 'boards/festival/snapshot')).json()) as Snapshot
  expect(snap).toEqual(follower.state)
})

test('separate spaces cannot access each other, including sockets and retained exports', async () => {
  const a = await join('ivy')
  const viewer = await join('noel')
  const stranger = await join('arina', 'studio', false)
  await expect(stranger.connect()).rejects.toThrow(/404/)
  const originMismatch = await join('luca', 'studio', false)
  await expect(originMismatch.connect(undefined, 'https://example.invalid')).rejects.toThrow(/403/)
  for (const kind of ['history', 'snapshot'])
    expect((await api(stranger.identity, `boards/studio/${kind}`)).status).toBe(404)
  expect((await api(viewer.identity, 'boards/studio/exports', 'POST')).status).toBe(403)
  const r = await api(a.identity, 'boards/studio/exports', 'POST')
  expect(r.status).toBe(201)
  const file = (await r.json()).path.slice('/api/'.length)
  expect((await api(stranger.identity, file)).status).toBe(404)
  expect((await api(viewer.identity, file)).status).toBe(403)
  expect((await (await api(a.identity, file)).json()).cards).toEqual(a.state.cards)
})

test('invalid input does not corrupt the room and sign-out disconnects the active socket', async () => {
  const a = await join('ivy')
  expect(await a.raw('{')).toMatchObject({ code: 'invalid_json' })
  expect(await a.raw('{}')).toMatchObject({ code: 'invalid_command' })
  const card = a.state.cards[0]
  if (!card) throw Error('Missing example')
  expect(
    await a.submit(save(card.id, card.version, { ...asDraft(card), owner: 'arina' })),
  ).toMatchObject({ code: 'invalid_owner' })
  const old = a.state.seq
  expect((await api(a.identity, 'session', 'DELETE')).status).toBe(200)
  await a.until(() => a.ws?.readyState === 3)
  expect((await api(a.identity, 'boards/studio/snapshot')).status).toBe(401)
  const b = await join('luca')
  expect(b.state.seq).toBe(old)
})
