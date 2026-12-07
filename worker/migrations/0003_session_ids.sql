ALTER TABLE sessions ADD COLUMN session_id TEXT;

UPDATE sessions
SET session_id = lower(hex(randomblob(16)))
WHERE session_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_session_id ON sessions(session_id);

CREATE TRIGGER IF NOT EXISTS trg_sessions_session_id
AFTER INSERT ON sessions
WHEN NEW.session_id IS NULL
BEGIN
  UPDATE sessions
  SET session_id = lower(hex(randomblob(16)))
  WHERE token_hash = NEW.token_hash;
END;
