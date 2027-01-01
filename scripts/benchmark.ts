import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import { type RecordRow, type Snapshot, save } from '../shared/protocol.ts'
import { api, login, PeerClient } from './client.ts'

const origin = 'http://127.0.0.1:6614'
const cursor = (seqs: number[], q: number) =>
  Number(seqs.toSorted((a, b) => a - b)[Math.ceil(q * seqs.length) - 1]?.toFixed(2))
const elapsed = (t: number) => Number((performance.now() - t).toFixed(2))

async function measure(n: number, board: string) {
  const people = ['ivy', 'luca', 'pia']
  const all = await Promise.all(
    Array.from(
      { length: n },
      async (_, i) => new PeerClient(await login(origin, people[i % 3] ?? 'ivy'), board),
    ),
  )
  const witness = all[0]
  if (!witness) throw Error('No clients')
  const latencies: number[] = []
  const disconnected = all.slice(n - Math.floor(n / 5))
  const connected = all.filter((peer) => !disconnected.includes(peer))
  const initial = all.map((_p, i) =>
    save(`test-${i}`, 0, {
      title: `Synthetic cue ${i}`,
      detail: 'Local load test',
      channel: 'Production',
      status: 'queued',
      owner: null,
      priority: 'normal',
    }),
  )
  try {
    await Promise.all(all.map((p) => p.connect()))
    const startSeq = witness.state.seq
    assert.equal(startSeq, 0)
    await witness.until(() => witness.presences.reduce((v, a) => v + a.connections, 0) === n)
    const start = performance.now()
    const send = async (peer: PeerClient, i: number, round: number) => {
      const first = initial[i]
      if (!first) throw Error('Missing fixture')
      const packet =
        round === 0
          ? first
          : save(first.id, round, { ...first.card, status: round % 2 === 0 ? 'queued' : 'active' })
      const t = performance.now()
      const result = await peer.submit(packet)
      latencies.push(elapsed(t))
      assert.equal(result.type, 'ack')
      assert.equal(result.replay, false)
    }
    await Promise.all(all.map((peer, i) => send(peer, i, 0)))
    await Promise.all(
      disconnected.map(async (p) => {
        await p.until(() => p.state.seq === n)
        await p.stop()
      }),
    )
    for (let round = 1; round <= 4; round++)
      await Promise.all(connected.map((peer, i) => send(peer, i, round)))
    const finished = elapsed(start)
    const total = latencies.length
    const reconnectStart = performance.now()
    await Promise.all(disconnected.map((p) => p.connect(p.state.seq)))
    await Promise.all(all.map((p) => p.until(() => p.state.seq === total)))
    const convergence = elapsed(reconnectStart)
    const first = initial[0]
    assert.ok(first)
    for (let r = 0; r < 5; r++) {
      const result: Awaited<ReturnType<PeerClient['submit']>> = await witness.submit(first)
      assert.equal(result.type, 'ack')
      assert.equal(result.replay, true)
      assert.equal(result.seq > 0, true)
    }
    const ref = (await (await api(witness.identity, `boards/${board}/snapshot`)).json()) as Snapshot
    assert.equal(ref.seq, total)
    for (const peer of all) assert.deepEqual(peer.state, ref)
    const projectionStart = performance.now()
    let projected = 0
    while (performance.now() - projectionStart < 16000) {
      const { events } = (await (await api(witness.identity, `boards/${board}/history`)).json()) as {
        events: RecordRow[]
      }
      projected = events[0]?.seq ?? 0
      if (projected === total && events.length === Math.min(150, total)) break
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    assert.equal(projected, total)
    return {
      board,
      clients: n,
      personas: 3,
      unique_writes: total,
      repeated_commands: 5,
      extra_writes: ref.seq - total,
      disconnected: disconnected.length,
      sync_delta: disconnected.filter((p) => p.syncMode === 'delta').length,
      sync_snapshot: disconnected.filter((p) => p.syncMode === 'snapshot').length,
      ack_p50_ms: cursor(latencies, 0.5),
      ack_p95_ms: cursor(latencies, 0.95),
      ack_max_ms: cursor(latencies, 1),
      write_phase_ms: finished,
      writes_per_second: Number(((total * 1000) / finished).toFixed(2)),
      reconnect_to_convergence_ms: convergence,
      converged_clients: n,
      projection_max_seq: projected,
      errors: 0,
    }
  } finally {
    await Promise.all(all.map((p) => p.stop()))
  }
}

const active = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(750) }).catch(
  () => null,
)
if (active) throw Error('The local benchmark port must be free')
const runner = spawn(process.execPath, ['scripts/local.mjs', 'bench'], {
  stdio: ['ignore', 'ignore', 'inherit'],
})
const stop = once(runner, 'exit')
try {
  let ready = false
  for (let round = 0; round < 150; round++) {
    if (runner.exitCode !== null) throw Error('Worker startup failed')
    ready = !!(
      await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1000) }).catch(() => null)
    )?.ok
    if (ready) break
    await new Promise((resolve) => setTimeout(resolve, 120))
  }
  assert.ok(ready, 'Worker was unavailable')
  const result = {
    started_at: new Date().toISOString(),
    environment: {
      system: os.platform(),
      arch: os.arch(),
      cpus: os.cpus().length,
      node: process.version,
      runtime: 'Wrangler local, one durable object per trial, loopback',
      sampling: 'closed loop, 3 ms client polling, 5 rounds, no cross-region transport',
    },
    trials: [await measure(10, 'studio'), await measure(50, 'festival')],
  }
  await mkdir('results', { recursive: true })
  const filename = `results/run-${Date.now()}.json`
  await writeFile(filename, `${JSON.stringify(result, null, 2)}\n`)
  console.log(filename, JSON.stringify(result.trials))
} finally {
  runner.kill('SIGTERM')
  await stop
}
