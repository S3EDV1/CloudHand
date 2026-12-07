# Cloudflare Worker control plane

This is an isolated Cloudflare Workers entry point. It uses Web Crypto and Web APIs; never import the Node.js MCP server or `node:crypto` modules into this runtime.

## Routes in this increment

- `GET /auth/github/start`: begin GitHub App user authorization with random state and PKCE S256.
- `GET /auth/github/start?mode=link`: link another GitHub identity to the currently signed-in MouseClick user.
- `GET /auth/github/callback`: verify browser-bound OAuth state, consume a short-lived one-time transaction, exchange the code server-side, verify the GitHub identity, and create/link the account.
- `GET /api/me`: return the authenticated user and safe GitHub account metadata. Tokens are never returned.
- `POST /auth/logout`: revoke the current server-side session.

## Configuration

Bind a D1 database as `DB`. Configure Worker secrets/vars:

- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET` (secret)
- `TOKEN_ENCRYPTION_KEY` (secret: base64url encoding of exactly 32 random bytes)
- `APP_BASE_URL` (canonical HTTPS origin)

Never commit real values. The encryption key must be backed up securely; losing it makes stored GitHub tokens unrecoverable. Rotate it only with an explicit re-encryption migration.

Apply `migrations/0001_auth.sql` before routing traffic. See `wrangler.example.toml` for a configuration template.

## Security controls

- Session cookies are Secure, HttpOnly, SameSite=Lax and host-scoped. Session tokens and OAuth state are stored only as SHA-256 hashes.
- Every OAuth transaction has a separate short-lived HttpOnly browser-binding cookie, preventing a callback started in another browser from logging in or linking an account here.
- PKCE verifiers and GitHub access/refresh tokens are encrypted with AES-256-GCM before D1 storage, using a fresh 96-bit IV per encryption.
- OAuth transactions expire after 10 minutes and are consumed with a conditional single-use `DELETE ... RETURNING`.
- GitHub identities are unique across MouseClick users. A linked identity cannot be silently transferred to another user.
- Account reads are scoped by the authenticated internal user ID. Tokens are never sent to the browser.

## Not yet implemented

Token refresh/revocation, unlink-account, repository listing and permission verification, Codespaces lifecycle routes, rate limiting, CSRF protection for dashboard state-changing actions, audit logs, workspace records, remote MCP authorization, and dashboard UI. Do not deploy as a public beta until these are implemented and reviewed.

The callback uses only the configured `APP_BASE_URL`; it never accepts a callback URL from request parameters.
