# Local concurrency measurements

macOS arm64, 10 logical CPUs, Node 24.22.3, Wrangler 4.177.0. Tests ran on loopback on 31 December 2026 in Ecuador. Three synthetic personas opened independent authenticated WebSockets. No hosted infrastructure or WAN traffic is included.

## Results

Median of five trial values for each column. The p95 column is the median of five per-trial p95 values, not a pooled percentile.

| Connections | Paused | Writes per trial | ACK p50 | ACK p95 | Reconnect to convergence | Local writes/s |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 2 | 42 | 9.16 ms | 13.53 ms | 14.13 ms | 678.84 |
| 50 | 10 | 210 | 41.71 ms | 78.77 ms | 46.39 ms | 539.10 |

Across both scenarios there were 1,260 unique writes, 50 intentional replays and zero extra writes. All clients reached the same snapshot. In the 10-client runs, two returning clients fetched a delta. In the 50-client runs, ten returning clients fetched a full snapshot because the 160-event gap exceeded the 120-event limit. The largest observed 50-client trial p95 was 85 ms.

[Trial 1](../results/run-1798767175591.json) · [Trial 2](../results/run-1798767728322.json) · [Trial 3](../results/run-1798767736060.json) · [Trial 4](../results/run-1798767744279.json) · [Trial 5](../results/run-1798767751980.json)

## Method

Run `npm run bench`. The harness creates its own state and uses ports 6614 and 9714. Every client first adds one card. One fifth of the connections then stop. Four rounds of edits take place on the remaining sockets. Returning clients reconcile by cursor, and the harness compares every client to the HTTP snapshot. Five exact retries must not increase the sequence. The test then confirms that the latest event is visible through D1 and that the bounded query returns the expected count.

The measured write phase includes closing the selected connections but excludes startup, the initial handshake, reconnect and the queue drain. ACK observations include a 3 ms polling interval. Reconnect time ends at matching sequence numbers, followed by exact snapshot equality checks. These are short, closed-loop experiments on a single machine. They are not sustained load, capacity or international latency measurements.

## Other checks

Four Vitest cases and seven Playwright protocol/UI cases passed. The suite covers one-winner conflicts, replay, reconnection, browser network loss, reload while pending, logout, roles, cross-workspace denials, private exports, keyboard controls, dragging and selected axe checks. A manual Worker restart also preserved the edited card and the three recorded events. Svelte reported zero errors and warnings. npm audit and an OSV lookup of 205 locked package/version pairs returned no known findings during the check.
