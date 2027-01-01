# ADR 001 · One writer per board

**Accepted**

## Decision

Route to `idFromName(space + "/" + board)` only after checking membership. A SQLite Durable Object stores identity, cards and an ordered sequence. A synchronous storage transaction compares the expected card version with the stored version, persists the card and records one event. No asynchronous provider call happens inside that transaction.

Use the WebSocket hibernation API and serializable attachment metadata. The live stream is authoritative for UI changes. A durable alarm submits pending rows in bounded batches to Queues. D1 deduplicates projected events by board and sequence. A publication failure leaves unqueued rows in SQLite for retry.

## Why not last-write-wins or a CRDT?

Overwriting a conflicting work assignment silently is a poor fit for an operations desk. The data is a small set of discrete fields rather than collaborative rich text. Review and explicit reapplication to a new version preserve operator intent and give a clear troubleshooting path.

## Limits and failure modes

A room is a serialization point. The current demonstration retains operations indefinitely and limits a single delta to 120 events. Production would require retention, revision-aware compaction, a recovery path for terminal queue failures and testing at expected peak load. An export can become orphaned if R2 succeeds and its metadata insert fails. No public URL is issued.

[WebSockets and hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) · [SQLite transaction API](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) · [Delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
