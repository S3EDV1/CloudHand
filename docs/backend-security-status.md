# Backend security status

This document records the controls implemented in the backend-hardening branch and the remaining verification work. It is not a claim that the service is production-ready.

## Implemented in this branch

- GitHub App web authorization uses PKCE S256, single-use state, a browser-binding cookie, and a short-lived OAuth transaction.
- GitHub user access and refresh tokens are encrypted with AES-256-GCM before storage. MouseClick session tokens are stored as SHA-256 hashes.
- New GitHub authorization requests ask for `offline_access`. Expired user access tokens are refreshed before GitHub API requests; rotated credentials are encrypted and persisted with a compare-and-swap update.
- Account unlinking requires an authenticated same-origin request and asks GitHub to delete the app authorization grant before deleting the local account record.
- Mutating Codespaces and unlink requests require a matching Origin. Codespaces creation validates JSON content type, body size, allowed fields, repository ID, ref, machine name, display name, and idle timeout.
- Persistent fixed-window limits are applied per linked account: 120 GitHub read/API requests per minute, 5 Codespaces creations per minute, 10 Codespaces state changes per minute, and 5 account unlink attempts per minute.
- Unauthenticated OAuth start/callback routes use hashed source-IP limits of 30/minute and 60/minute respectively. Cloudflare supplies the edge IP; the Node host derives it from the immediate socket peer.
- Successful Codespaces create/start/stop/delete and account-unlink actions write audit events without storing access tokens or request bodies.
- SQLite self-hosting applies all numbered SQL migrations in order. CI validates all migration files.
- Authenticated users can list their active sessions without exposing token hashes and revoke other sessions while preserving the current session; the mutation requires a matching Origin.
- Authenticated users can view the latest 50 audit events scoped to their own user ID.
- An optional single-workspace stateless MCP HTTP preview is added in the open PR stack. It uses a fixed-expiry bearer token, exact Host validation, an optional Origin allowlist, a 1 MiB request-body limit, and a per-process request limit; the Codespaces port is private. Tokens are configured manually in the Codespace and are not centrally issued or revoked by the dashboard.

## Limits and remaining work

- Unauthenticated OAuth start/callback routes are limited to 30/minute and 60/minute per source-IP hash. Cloudflare supplies `CF-Connecting-IP`; the Node host strips client-supplied copies and derives it from the socket peer. Behind a reverse proxy, this is the proxy address, so configure per-client limits at the proxy and do not trust arbitrary `X-Forwarded-For` headers.
- Expired OAuth transactions, sessions, and rate-limit buckets are cleaned opportunistically. Audit events still have no scheduled retention cleanup; define a bounded policy before long-term production use.
- Audit history is available through a tenant-scoped API and dashboard view (latest 50 events); export and retention controls remain unimplemented.
- There is no GitHub App authorization-revocation webhook handler yet. A revoked token is expected to fail at GitHub and may require the user to reconnect.
- Session management lists active sessions, supports bulk revocation of other sessions, and supports revoking one other session by opaque identifier. The current session and sessions owned by other users are protected; successful individual revocations are audited. Audit retention/export and coverage for other session-management events remain open.
- Live GitHub OAuth, refresh-token rotation, grant revocation, and real Codespaces billing/lifecycle have not been tested against a configured GitHub App.
- Multi-instance refresh-token rotation must be exercised against the actual D1/SQLite deployment topology. The conditional database update and reread handle a common concurrent-rotation race, but this branch has not yet passed a live concurrency test.

## Required before production

1. Run the full CI workflow on this branch and resolve every failure.
2. Apply migration `0002_security_controls.sql` to any existing D1 database before deploying the updated Worker.
3. Configure a GitHub App with expiring user tokens and verify the `offline_access` flow.
4. Test account linking/unlinking with two real GitHub accounts and confirm tenant isolation.
5. Add an explicit audit retention/access policy and configure per-client OAuth rate limits at the reverse proxy for Node deployments.
6. Complete security review and explicit approval before production deployment.
