CREATE TABLE IF NOT EXISTS oauth_consent_bindings (
  handle TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_consent_bindings_expiry ON oauth_consent_bindings(expires_at);
