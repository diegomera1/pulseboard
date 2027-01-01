# PulseBoard

**In development** · Local multi-client demo · [Español](README.es.md)

[Watch the local demo · 39 s](docs/demo.mp4) · [English captions](docs/demo.en.vtt) · [Subtítulos en español](docs/demo.es.vtt)

Live production crews need to know whether a change was saved, superseded or still waiting in a disconnected tab. PulseBoard keeps one ordered stream per board, shows presence and makes competing changes explicit.

![Live production crew, four workflow stages and connected operators](docs/images/board.png)

## Local start

Use Node 24.22.3 or a compatible 24 LTS release. No Cloudflare login or paid resources are needed.

```sh
npm ci --ignore-scripts
npm run setup
npm run build
npm run dev
```

Open [127.0.0.1:6214](http://127.0.0.1:6214) in two different browser profiles. Sign in as Ivy and Luca at Signal House. Use only fictional information. The demonstration runs Wrangler with local bindings and stores state under `.local/state`. The server listens on loopback. Rebuild after editing the Svelte client.

### Try a conflict

1. Pause Ivy's sync and edit a card. This records the draft in that tab.
2. In Luca's separate profile, change the same card and save.
3. Resume sync for Ivy. The server rejects the stale version and shows [the difference](docs/images/conflict.png). Compare both copies and choose **Keep current** or **Apply my edit**.
4. Move a card by dragging, using the arrow button or changing its status in the keyboard-accessible editor. Compare the result in the second profile.
5. Open Activity and allow time for the queue. The owner can export a committed JSON snapshot. Viewers cannot edit or export.

[Sign-in](docs/images/accounts.png) · [Paused edits](docs/images/pending.png) · [Activity](docs/images/log.png) · [Mobile](docs/images/mobile.png)

## Engineering walkthrough

![What happens after a lost reply?](docs/decision.en.svg)

Interrupt a connection after an edit is committed. The client retains the operation ID until confirmation. The board can recognize a repeat and return the earlier result. Reconnection requests missed events or a fresh snapshot.

[Reproduce the checks](docs/evidence.md) · [Study guide](docs/study.md) · [AI assistance](docs/AI-ASSISTANCE.md)

## Architecture

```mermaid
flowchart LR
    A[Svelte tab A] <-->|WebSocket| W[Worker and D1 membership]
    B[Svelte tab B] <-->|WebSocket| W
    W -->|space plus board| DO[SQLite Durable Object]
    DO -->|committed events| Q[Cloudflare Queues]
    Q --> D[(D1 activity log)]
    W -->|owner export| R[(Private R2 snapshot)]
```

The Worker authorizes the upgrade. The Durable Object serializes board edits, stores operations and broadcasts only after a successful transaction. Presence is connection state. D1 activity can lag behind the board. The activity log is not used to accept edits.

## Reproduce the checks

```sh
npm run lint
npm test
npx playwright install chromium
npm run e2e
npm run bench
```

Playwright can also use `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. The test harness and benchmark start their own isolated local Worker processes on 6414 and 6614 respectively. Each produces a fresh dataset. The benchmark uses three fictional identities across 10 and 50 independently authenticated sockets. The code checks the final state of every connection, not only the number of acknowledgements.

[Five-run measurements](docs/evidence.md) · [Wire protocol](docs/protocol.md) · [Tradeoffs](docs/adr/001-order.md) · [Study guide](docs/study.md) · [AI assistance](docs/AI-ASSISTANCE.md)

## Boundaries

The checked-in setup is local only. There are no production credentials, public deployments or measured inter-region latencies. Local cloud spend was USD 0 before device and electricity costs. A hosted version needs real identity, tested connection quotas, retention settings and usage limits. The demo caps a room at 100 connections and approximately 500 cards. The operation history is retained without compaction. A paused edit survives a page reload within the current session and tab. Closing the tab or signing out may discard it. This is not a cold-start offline application.

The original source is MIT licensed. Inter, Space Grotesk and Lucide retain their respective licenses.
