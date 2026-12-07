# MouseClick control plane

The GitHub authentication and Codespaces API control plane can run on a regular Node.js host. Cloudflare Workers are not required.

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

The GitHub App callback URL must be exactly `APP_BASE_URL/auth/github/callback`. Configure the GitHub App user authorization flow and only the repository/Codespaces permissions the user needs.

## Run

```bash
npm ci
npm run build:control-plane
npm run start:control-plane
```

The server applies the existing SQL migration on startup, enables SQLite foreign keys and WAL, and restricts the database file permissions where supported. Back up the database and encryption key separately. Losing the encryption key makes stored GitHub tokens unrecoverable.

## Deployment notes

This host is intentionally a normal long-running Node.js process, not an edge/serverless function. Put it behind HTTPS, preserve the SQLite file across restarts, restrict network access to the process, and do not expose the unauthenticated MCP stdio process over the network. The current remote MCP transport, authenticated desktop viewer, rate limits, token refresh/revocation, unlink-account flow, audit log, and team workspace authorization are not implemented by this host yet.

## Validation

`npm run build:control-plane` type-checks and builds the Worker-compatible routes for Node. `npm run test:control-plane` runs a local SQLite migration and HTTP smoke test without contacting GitHub or creating a Codespace.
