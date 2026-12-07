# MouseClick control plane

The GitHub authentication and Codespaces API control plane can run on a regular Node.js host. Cloudflare Workers are optional; the self-hosted Node host uses the same route implementation with built-in SQLite and serves the dependency-free dashboard at `/`, keeping browser UI and `/api`/`/auth` routes same-origin.

## Requirements

- Node.js 24.15.0 or newer for the self-hosted SQLite host (uses built-in `node:sqlite`; no SQLite npm package is installed). The existing MCP server remains compatible with Node.js 22+.
- A persistent writable directory for the SQLite database.
- HTTPS termination in production (for example, a reverse proxy). The Node process should normally bind to localhost behind that proxy.
- Outbound HTTPS access to GitHub OAuth and REST APIs.

## Configure

Set these environment variables in the host's secret manager or shell. Do not commit them:

- `APP_BASE_URL`: canonical public HTTPS origin, for example `https://mouseclick.example.com`.
- `GITHUB_CLIENT_ID`: GitHub App client ID.
- `GITHUB_CLIENT_SECRET`: GitHub App client secret.
- `TOKEN_ENCRYPTION_KEY`: base64url encoding of exactly 32 cryptographically random bytes.
- `MOUSECLICK_DB_PATH`: optional persistent SQLite file path (default: `./data/mouseclick.sqlite`).
- `HOST`: optional bind address (default: `127.0.0.1`).
- `PORT`: optional port (default: `8787`).

The GitHub App callback URL must be exactly `APP_BASE_URL/auth/github/callback`. Configure the GitHub App user authorization flow and only the repository/Codespaces permissions the user needs. The authorization request asks for `offline_access` so GitHub issues expiring user access and refresh tokens; this parameter does not grant extra GitHub permissions.

## Run

```bash
npm ci
npm run build:control-plane
npm run start:control-plane
```

The server applies all numbered SQL migrations on startup, enables SQLite foreign keys and WAL, and restricts the database file permissions where supported. Back up the database and encryption key separately. Losing the encryption key makes stored GitHub tokens unrecoverable.

## Implemented controls

- `GET /healthz` provides an explicit JSON health check; unknown paths return 404. The portable Node host serves only the dashboard's allowlisted HTML, JS, and CSS files at `/`, `/app.js`, and `/styles.css`.
- GitHub App OAuth uses PKCE S256, random single-use state, a short-lived OAuth transaction, and a browser-binding cookie.
- Session cookies are HttpOnly, Secure, SameSite=Lax; session tokens are stored as SHA-256 hashes.
- GitHub access and refresh tokens are encrypted at rest with AES-256-GCM.
- Expired user access tokens are refreshed before GitHub API calls. GitHub's refresh response rotates both tokens, and the database update uses a conditional compare-and-swap.
- Account unlinking requests GitHub grant revocation before deleting the local linked-account record.
- Codespaces create/start/stop/delete operations require a same-origin request. Codespaces creation validates fields and limits the request body to 8 KB while streaming.
- Persistent fixed-window rate limits apply to authenticated GitHub account reads (120/minute), Codespaces creation (5/minute), Codespaces state changes (10/minute), and account unlink attempts (5/minute).
- Unauthenticated OAuth start/callback routes also use hashed source-IP fixed-window limits of 30/minute and 60/minute respectively.
- Successful Codespaces mutations and account unlinking write audit events without recording tokens or request bodies.
- `GET /api/activity` returns the latest 50 audit events for the authenticated user only.
- `GET /api/sessions` lists up to 50 active sessions with the current session first and without exposing token hashes; `POST /api/sessions/revoke-others` revokes other sessions while preserving the current session and requires a same-origin request.

## Remaining security and production gates

This implementation is not yet production-ready. CI tests and the local desktop/noVNC smoke test do not replace live integration tests.

- Live GitHub App OAuth, expiring-token issuance, refresh-token rotation, and grant revocation have not been tested against a configured GitHub App.
- Refresh-token rotation still needs a live multi-instance concurrency test. A concurrent request may briefly fail if it tries the old refresh token before the winning request commits the rotated token.
- Unauthenticated OAuth start/callback routes now have fixed-window limits of 30/minute and 60/minute per source-IP hash. Cloudflare supplies `CF-Connecting-IP`; the Node host strips client-supplied copies and derives it from the socket peer. Behind a reverse proxy, all users may share the proxy IP, so configure per-client rate limits at that proxy. Do not trust arbitrary `X-Forwarded-For` headers.
- Expired OAuth transactions, sessions, and rate-limit buckets are cleaned opportunistically. Audit events still need a bounded retention policy and cleanup.
- Audit history and session management are now available in the dashboard, but individual-session revocation and audit export are not implemented.
- There is no GitHub App authorization-revocation webhook handler yet.
- Session management supports current-session logout, listing active sessions, and revoking all other sessions. Individual-session revocation remains unimplemented.
- Cross-tenant authorization, multiple real GitHub accounts, and real Codespaces billing/lifecycle need end-to-end verification.
- The OAuth-protected remote MCP Worker now exists in source, with account-scoped list/start tools. Deployment, live MCP client interoperability, workspace-bound credential lifecycle, graceful Codespace stop, and an authenticated desktop viewer remain incomplete. Shared teams and workspace authorization are intentionally out of scope.

## Deployment notes

This host is intentionally a normal long-running Node.js process, not an edge/serverless function. It serves the dashboard at `/` and the authenticated control-plane routes at the same origin. Put it behind HTTPS, preserve the SQLite file across restarts, restrict network access to the process, and do not expose the unauthenticated MCP stdio process over the network. The separate Vercel preview remains static and is not connected to this backend. For Cloudflare, apply the matching D1 migrations and keep the Worker secrets in the platform secret store.

## Validation

- `npm run build:control-plane` builds the portable control-plane code.
- `npm run test:control-plane` runs local SQLite migration and HTTP smoke tests without contacting GitHub or creating a Codespace.
- `npx tsx --test worker/src/index.test.ts` runs Worker security primitive and route tests.
- The repository CI also runs MCP/desktop tests, builds the Codespaces container, and smoke-tests protected desktop/noVNC startup.
