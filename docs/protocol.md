# Communication and recovery

## HTTP surface

All routes use the `/api` prefix. A same-origin POST to session selects a listed local persona. GET session resolves that identity, workspace, boards, roles and CSRF value. A DELETE to session requires the CSRF header, revokes the D1 session and asks every relevant room to close its sockets. Write endpoints require the same Origin. The browser does not choose its workspace by sending an organization header.

| Path | Operation |
| --- | --- |
| `/health` | Check the local Worker. |
| `/boards/{id}/socket` | WebSocket upgrade, optional non-negative `since` cursor. |
| `/boards/{id}/snapshot` | Read current cards and the committed sequence. |
| `/boards/{id}/history` | Read up to 150 projected D1 events in reverse sequence. |
| `/boards/{id}/exports` | Owner-only POST freezes a JSON snapshot and returns an authorized path. |
| `/boards/{id}/exports/{key}` | Owner-only GET checks the board, workspace and stored export metadata before R2 access. |

## Protocol

```mermaid
sequenceDiagram
  participant A as Operator A
  participant R as Room
  participant B as Operator B
  A->>R: Authorized upgrade with no prior cursor
  R-->>A: Snapshot and current sequence
  B->>R: Save card at expected version 1
  R->>R: Commit card version 2 and event
  R-->>A: Event with next sequence
  R-->>B: Event and receipt for operation ID
  A->>R: Submit stale version 1
  R-->>A: Reject with current card
  A->>R: Confirm a new operation against version 2
  R-->>A: Event and receipt
  R-->>B: Same event
```

- A `save` contains a UUID operation ID, card ID, expected version and editable fields from [the shared protocol](../shared/protocol.ts). Version zero means create. On success the server sends `event` to connected members and `ack` to the caller.
- The same actor and normalized payload can replay the same operation ID. Only the existing acknowledgement is returned. A different payload or actor is rejected. A version mismatch returns the current card.
- A cursor up to 120 events behind receives a delta. A missing, invalid, future or older cursor receives a snapshot. Applying a gap restarts synchronization. Older duplicates leave local state unchanged.
- A pending operation remains in browser session storage until acknowledged. A reconnect resends the exact same operation. The cache is scoped by board, actor and the current login generation.
- A manual pause differs from browser network loss. The browser tests cover both. Presence reports connections per member. A single operator may occupy several tabs.
