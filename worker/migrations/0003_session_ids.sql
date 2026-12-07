CREATE TABLE IF NOT EXISTS session_identifiers (
  token_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
  session_id TEXT NOT NULL UNIQUE
);

INSERT OR IGNORE INTO session_identifiers (token_hash, session_id)
SELECT token_hash, lower(hex(randomblob(16)))
FROM sessions;

CREATE TRIGGER IF NOT EXISTS trg_session_identifiers_insert
AFTER INSERT ON sessions
BEGIN
  INSERT OR IGNORE INTO session_identifiers (token_hash, session_id)
  VALUES (NEW.token_hash, lower(hex(randomblob(16))));
END;
