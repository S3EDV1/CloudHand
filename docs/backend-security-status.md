# Backend security status

This document separates implemented controls from production requirements. It is not a claim that MouseClick is production-ready.

## Implemented in the current redesign branch

- GitHub App web authorization uses PKCE S256, single-use state, browser-binding cookies, and short-lived OAuth transactions.
- GitHub access and refresh tokens are encrypted with AES-256-GCM before storage. MouseClick session tokens are stored as SHA-256 hashes.
- Expiring GitHub user tokens are refreshed before GitHub API calls; rotated credentials use a conditional update to reduce concurrent refresh races.
- Account unlinking requires an authenticated same-origin request and asks GitHub to revoke the App grant before deleting the local account.
- Codespaces list/create/start/stop/delete routes are scoped to the selected linked GitHub account and current MouseClick user. Create verifies repository access; delete requires explicit confirmation.
- Request bodies are size-limited; same-origin checks protect mutations; fixed-window rate limits are stored in SQLite/D1.
- Unauthenticated OAuth start/callback routes use source-IP-derived limits. Cloudflare uses CF-Connecting-IP; the Node host strips spoofed CF-Connecting-IP headers and derives the peer from the socket.
- Successful Codespaces mutations, account unlink, and individual session revocation are recorded in audit events without tokens or request bodies.
- Active sessions can be listed without exposing token hashes. Users can revoke all other sessions or one selected other session; the current session is protected.
- The session identifier migration creates opaque IDs in a separate table and uses a trigger, so the public session ID is not the authentication token or its hash.
- The portable Node host applies numbered migrations and serves the dashboard and same-origin APIs.
- MCP tools are being migrated to Prefect's FastMCP TypeScript framework. stdio remains the default transport.
- An optional stateless Streamable HTTP preview is implemented through FastMCP for one private workspace process. It requires a 32-byte random bearer token with a fixed expiry, exact Host validation, optional exact Origin allowlisting, a 1 MiB request-body cap, and a 120-request-per-minute per-process limit. The Codespaces forwarded port is configured private.
- The remote MCP preview token is currently configured manually through environment variables. It is not issued, listed, rotated, or revoked through the dashboard.

## Known limits

- The remote MCP preview is single-workspace only. It does not yet have per-user/project/workspace credentials, team roles, cross-tenant authorization, or a central revocation API.
- Browser and desktop adapters still use process-local state. A single Codespace process is the intended boundary for the preview, but the multi-workspace runtime manager and lifecycle isolation are not yet implemented.
- There is no authenticated dashboard live-desktop viewer or evidence timeline. The current noVNC path is a private development port, not a production viewer.
- There is no GitHub App authorization-revocation webhook handler. Revoked GitHub grants may require a reconnect.
- Expired OAuth transactions, sessions, and rate-limit buckets are cleaned opportunistically. Audit events have no scheduled retention cleanup or export controls.
- The Node host's OAuth IP limit sees the immediate socket peer. Behind a reverse proxy, configure per-client limits at the trusted proxy; do not trust arbitrary X-Forwarded-For headers.
- Live GitHub OAuth, refresh-token rotation, grant revocation, account linking with two real accounts, and Codespaces billing/lifecycle have not been verified against a configured test GitHub App.
- Multi-instance refresh-token rotation and rate-limit behavior have not been validated under production concurrency.
- Browser destination controls are not a complete network-layer SSRF/DNS-rebinding defense. Redirects, IPv6, DNS answers, browser downloads, and container egress still require hardening.

## Required before production

1. Complete FastMCP migration and compatibility tests on both stdio and authenticated HTTP.
2. Implement workspace-scoped browser/desktop runtimes and prove cross-workspace isolation.
3. Replace the manually configured preview token with hashed, expiring, revocable credentials bound to user, project, workspace, and scopes.
4. Implement project/team memberships and owner/manager/editor/viewer authorization at API, MCP, and viewer boundaries.
5. Implement a short-lived, authenticated WebSocket/noVNC viewer and real screenshot evidence timeline.
6. Run live GitHub OAuth, token refresh/revocation, linked-account, and Codespaces lifecycle tests with a user-owned GitHub App test configuration. Never paste secrets into chat or commit them.
7. Define audit retention, backup/restore, deletion, and proxy-aware operational policies.
8. Complete DNS/IP/redirect/download hardening, dependency/container review, and an independent security review.
9. Keep the release candidate in draft until every required check passes. Merge and deployment require separate owner approval.
