CREATE TABLE spaces(id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
CREATE TABLE boards(
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id),
  name TEXT NOT NULL,
  UNIQUE(space_id,id)
) STRICT;
CREATE TABLE members(
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','editor','viewer')),
  UNIQUE(space_id,id)
) STRICT;
CREATE TABLE sessions(
  session_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  csrf TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE activity(
  space_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  title TEXT NOT NULL,
  state TEXT NOT NULL,
  at INTEGER NOT NULL,
  FOREIGN KEY (space_id,board_id) REFERENCES boards(space_id,id),
  FOREIGN KEY (space_id,actor_id) REFERENCES members(space_id,id),
  PRIMARY KEY(board_id,seq)
) STRICT;
CREATE TABLE exports(
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  at INTEGER NOT NULL,
  FOREIGN KEY (space_id,board_id) REFERENCES boards(space_id,id),
  FOREIGN KEY (space_id,actor_id) REFERENCES members(space_id,id)
) STRICT;
