# GitHub App authentication and Codespaces integration

## Scope

The open feature PR adds a Cloudflare Worker control plane, D1 schema, GitHub-only login, multiple linked GitHub identities, encrypted token storage, repository discovery, and account-scoped Codespaces routes. It is still an un-deployed implementation branch, not a public multi-user service.

## GitHub App configuration

Create one GitHub App for MouseClick and enable the user authorization (OAuth) flow. Set the callback URL to the exact deployed Worker URL plus `/auth/github/callback`. Keep the Client ID in Worker configuration and Client Secret in Worker secrets. Never put the secret in browser code, Git, or logs.

The Worker routes are:

- `GET /healthz`: return `{ "status": "ok" }` for health checks.
- `GET /auth/github/start`: start a MouseClick login.
- `GET /auth/github/start?mode=link`: start linking another GitHub identity; requires a current MouseClick session.
- `GET /auth/github/callback`: validate state and browser binding, consume the transaction once, exchange the code server-side, verify the GitHub profile, then create/login or link the account.
- `GET /api/me`: return the internal MouseClick user ID and safe linked-account metadata.
- `GET /api/sessions`: list up to 50 active sessions for the current user, prioritizing the current session and never returning token hashes.
- `POST /api/sessions/revoke-others`: revoke all other sessions while preserving the current session; requires a matching same-origin request.
- `GET /api/activity`: return the latest 50 audit events for the authenticated user only.
- `POST /auth/logout`: revoke the current server-side session.
- `GET /api/github/accounts/{accountId}/repositories`: list repositories visible to that selected linked account.
- `GET /api/github/accounts/{accountId}/codespaces`: list that account's Codespaces. Optional `page` is bounded.
- `POST /api/github/accounts/{accountId}/codespaces`: create a Codespace after validating the repository ID and confirming that the same GitHub account can access it.
- `POST /api/github/accounts/{accountId}/codespaces/{name}/start` and `/stop`: request lifecycle changes.
- `DELETE /api/github/accounts/{accountId}/codespaces/{name}`: delete only after the caller sends JSON `{"confirm":true}`.

All account-token lookups include both the account ID and authenticated MouseClick user ID. A caller cannot choose another user's token by supplying a GitHub username or arbitrary account ID. The selected account is never silently changed.

## D1 and encryption

Apply all numbered migrations in `worker/migrations/` before using the Worker. `0001_auth.sql` creates the core identity/session tables; `0002_security_controls.sql` adds rate-limit buckets and audit events. The portable Node host applies numbered migrations in order at startup. The schema includes:

- `users`: internal MouseClick identities.
- `github_accounts`: multiple GitHub identities per MouseClick user, unique by GitHub user ID.
- `oauth_transactions`: short-lived one-time state, browser-binding hash, and encrypted PKCE verifier.
- `sessions`: hashed opaque session tokens with expiry.
- `rate_limit_buckets`: fixed-window per-user request counters.
- `audit_events`: user-scoped records for successful Codespaces mutations and account unlinking.

GitHub access/refresh tokens and PKCE verifiers use AES-256-GCM with a fresh 96-bit IV. The 32-byte encryption key is a Worker secret named `TOKEN_ENCRYPTION_KEY`, encoded as base64url. Never commit a real key. Losing the key makes stored tokens unrecoverable; rotation requires an explicit re-encryption migration.

Session cookies are Secure, HttpOnly, SameSite=Lax and host-scoped. OAuth callbacks must arrive with the per-transaction browser-binding cookie and matching state. Link callbacks also require the same MouseClick session that initiated linking. OAuth transactions expire after 10 minutes and are consumed once. Expired OAuth transactions and sessions are cleaned opportunistically when OAuth starts; expired rate-limit buckets are cleaned during rate-limited requests. Audit-event retention still needs an explicit policy.

## Worker configuration

Start from `worker/wrangler.example.toml`, replace the D1 database ID and canonical app domain, then configure Worker secrets:

- `GITHUB_CLIENT_SECRET`
- `TOKEN_ENCRYPTION_KEY`

Set `GITHUB_CLIENT_ID` as a Worker variable or secret. Apply the D1 migration before enabling the Worker route. The example config is a template only; no deployment has been performed.

## GitHub permissions and Codespaces

Configure the GitHub App with the least repository permissions needed for the API operations:

- Codespaces read for listing and inspecting.
- Codespaces write for creating and deleting.
- Codespaces lifecycle admin write for starting and stopping.

The create route verifies the repository with the same selected account before submitting the Codespaces create request. GitHub may return `201` or `202`; the result is reported as accepted, not as ready. A future dashboard must poll the authoritative Codespaces state.

Users must use their own linked GitHub accounts and stay within their own Codespaces quota. MouseClick must not rotate accounts to bypass usage limits.

## Still required before production

- Live browser-based GitHub OAuth, refresh-token rotation, revocation, account unlink, and Codespaces lifecycle tests against a configured GitHub App.
- Proxy-aware per-client rate limits for Node-host deployments behind a reverse proxy. The Node host safely limits by its immediate socket peer; configure the proxy to rate-limit individual clients and do not trust arbitrary forwarding headers.
- Audit-event retention/export policy and scheduled cleanup remain unimplemented. Individual-session revocation is implemented in the open PR stack with opaque session IDs, current-session protection, tenant checks, and audit logging.
- Codespaces status polling and persistent workspace records.
- Authenticated remote MCP transport with short-lived workspace-scoped credentials, per-workspace process/resource isolation, origin checks, rate limits, and cross-tenant tests. Do not expose the stdio MCP server over HTTP as-is.
- Team/project sharing authorization and manager-defined roles.
- Authenticated live desktop viewer, evidence timeline, and tested Codespaces desktop lifecycle.
- Production deployment, operational monitoring, backup/restore, and recovery procedures.

The portable Node host serves the dashboard and authenticated API routes from the same origin. The separate Vercel preview is static and not connected to a live backend. Live GitHub App configuration and end-to-end OAuth/Codespaces verification are still required before real account management.

Do not expose the Worker or Node host as a public beta until the above controls are implemented and reviewed.

## Validation

CI runs:

```bash
npm run typecheck
npx tsc --noEmit -p worker/tsconfig.json
npm test
npx tsx --test worker/src/index.test.ts
npm run build
```

The GitHub OAuth and Codespaces API operations have not been tested against a real GitHub App or by creating a real Codespace. Automated tests must use mocked provider responses so CI does not consume anyone's Codespaces quota.
