import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const cmd = process.argv[2]
const test = cmd === 'test' || cmd === 'bench'
const port = cmd === 'bench' ? 6614 : test ? 6414 : 6214
const env = { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false' }
const cli = join('node_modules', '.bin', 'wrangler')
mkdirSync('.local', { recursive: true })
mkdirSync('dist', { recursive: true })
const state = test ? mkdtempSync('.local/isolated-') : '.local/state'
const storage = ['--local', '--persist-to', state]
if (cmd === 'setup' || test) {
  for (const args of [
    ['d1', 'migrations', 'apply', 'DB', '--force'],
    ['d1', 'execute', 'DB', '--file', 'scripts/fixtures.sql', '--yes'],
  ]) {
    execFileSync(cli, [...args, ...storage], { env, stdio: ['ignore', 'ignore', 'inherit'] })
  }
}
if (cmd === 'dev' || test) {
  const child = spawn(
    cli,
    [
      'dev',
      ...storage,
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--inspector-port',
      String(port + 3100),
      '--no-show-interactive-dev-session',
    ],
    { env, stdio: 'inherit' },
  )
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s))
  child.on('exit', (code) => {
    if (test && state.startsWith('.local/isolated-')) rmSync(state, { recursive: true, force: true })
    process.exitCode = code ?? 0
  })
}
