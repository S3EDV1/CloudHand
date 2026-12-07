# Remote MouseClick MCP and OAuth

## What is included in this implementation

The separate Worker entrypoint is `worker/src/mcp-worker.ts`. It wraps the existing dashboard/control-plane Worker with Cloudflare's OAuth 2.1 provider and exposes a stateless MCP HTTP endpoint at `/mcp`. It must be routed on the **same HTTPS origin** as the dashboard, because the existing `__Host-` session cookie is host-only and cannot be shared with a different `workers.dev` or custom hostname.

Pinned direct dependencies:
- `agents@0.35.0`
- `@modelcontextprotocol/server@2.4.0`
- `@cloudflare/workers-oauth-provider@1.4.0`

The Agents SDK 0.35.0 peer dependency expects MCP server SDK 2.4.0. The Worker uses the current `createMcpHandler` API and does not create a Durable Object merely to hold MCP protocol sessions.

## OAuth flow

1. The user signs into the MouseClick dashboard with GitHub first.
2. The MCP client discovers the protected resource metadata at the MCP endpoint and starts OAuth 2.1 authorization with PKCE.
3. MouseClick's `/authorize` endpoint validates the client, redirect URI, resource and PKCE through Workers OAuth Provider.
4. MouseClick shows a consent page with the client name, redirect hostname and requested scopes.
5. The authorization grant stores only the verified MouseClick user ID in encrypted OAuth props.
6. Every MCP request is authenticated by OAuth Provider. The tool server derives the user ID from verified `ctx.props`; it never accepts a user ID as a tool argument.
7. The consent handle is also bound server-side to the MouseClick user who opened the consent page. The binding is single-use and expires with the provider's ten-minute consent window. If the signed-in MouseClick account changes before approval, the consent is rejected and must be restarted.

The baseline permission is `mcp:read`, so read-only clients can list linked accounts and Codespaces without receiving write access. `codespace_start` checks for `mcp:write` and returns a clear permission error when it is absent; the user must reconnect and approve that additional scope before starting Codespaces.

If the browser is not already signed into MouseClick, the consent endpoint asks the user to sign into the dashboard and reconnect the MCP client. A seamless login return to the pending consent request is not implemented yet.

## Exposed tools

- `mouseclick_github_accounts`: lists only GitHub accounts linked to the authenticated MouseClick user.
- `codespaces_list`: lists Codespaces owned by the selected linked GitHub account.
- `codespace_start`: starts an existing Codespace after confirming it belongs to the selected authenticated GitHub account. It never creates a replacement.

`codespace_stop` is deliberately registered as unavailable and returns `SAFE_SHUTDOWN_NOT_READY`. It does not send a GitHub stop request. The runtime drain/save/acknowledgement bridge is not yet implemented, so exposing a real stop action would risk cutting off unfinished work.

## Deployment configuration (not deployed by this change)

Use `worker/wrangler.mcp.example.toml` as a separate Worker configuration. Before deployment, replace all placeholders and configure:

1. A KV namespace bound as `OAUTH_KV` for OAuth clients, grants and tokens.
2. The same existing D1 database ID used by the dashboard/control-plane Worker.
3. `APP_BASE_URL`, `MCP_ISSUER_URL`, and `MCP_RESOURCE_URL` must share the same HTTPS origin. `APP_BASE_URL` and `MCP_ISSUER_URL` are the origin root; `MCP_RESOURCE_URL` is that origin plus `/mcp`. The Worker code rejects mismatched origins. Route `/mcp*`, `/authorize*`, `/oauth/*`, and `/.well-known/*` to the MCP Worker using the route examples in `worker/wrangler.mcp.example.toml`; keep `/auth/*`, `/api/*`, and dashboard assets on the existing control-plane Worker.
4. Worker secrets `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `TOKEN_ENCRYPTION_KEY`. Secrets must be configured separately for this Worker; they are not inherited from another Worker.
5. The GitHub App's Codespaces read permission and `Codespaces lifecycle admin: write` permission for start operations.

The config enables `global_fetch_strictly_public` for Client ID Metadata Documents, as required by Workers OAuth Provider. The provider's URL validation and OAuth PKCE/consent checks remain mandatory.

No KV namespace, Worker deployment, custom domain, D1 database, GitHub App permission, secret, or Codespace was created or changed by this repository commit. The operator must perform those steps explicitly.

## Session timer status

The user-approved session timer is not exposed as a working tool yet. It must be persisted outside the Codespace and, at expiry, block new operations, drain the runtime queue, save files, obtain a verified acknowledgement, and only then call GitHub Stop. It must never call Delete or create a Git commit/push. The authenticated runtime bridge and end-to-end tests are still required.

## Verification boundaries

The repository CI can type-check the Worker and test existing control-plane helpers. It does not prove a live OAuth browser flow, client interoperability, production KV/D1 bindings, GitHub App permission configuration, real Codespaces start, or safe runtime shutdown. Those require separate integration tests and explicit deployment approval.
