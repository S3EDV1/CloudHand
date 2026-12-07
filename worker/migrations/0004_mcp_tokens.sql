CREATE TABLE IF NOT EXISTS mcp_tokens (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES github_accounts(id) ON DELETE CASCADE,
  github_user_id INTEGER NOT NULL,
  codespace_name TEXT NOT NULL,
  repository_full_name TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  last_used_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_mcp_tokens_user_workspace
  ON mcp_tokens(user_id, account_id, codespace_name, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mcp_tokens_expiry
  ON mcp_tokens(expires_at, revoked_at);
