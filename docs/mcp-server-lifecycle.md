# MCP server lifecycle and per-user runtime isolation

## Current runtime model

The FastMCP server exposes browser and virtual-desktop tools. The current redesign separates server construction from workspace ownership:

- `WorkspaceRuntime` owns one Playwright browser session, one desktop adapter, and one shared FIFO operation queue.
- `WorkspaceRuntimeRegistry` resolves an authenticated runtime by the verified `(userId, workspaceId)` pair. No other user can share or resolve that browser and desktop.
- The runtime registry is explicitly keyed by user and workspace. Team membership and shared workspace resolution do not exist.
- `createAuthenticatedRuntimeResolver` requires verified MCP authentication, the `mcp` scope, and non-empty `userId` and `workspaceId` claims. It uses those verified claims to resolve only that user's runtime. There is no team membership or role lookup.
- A user can control only their own runtime. Revoking that user's credential or stopping their workspace blocks future requests and closes the corresponding runtime.
- A runtime requires an explicit display provider and optional `closeDisplay` cleanup callback. The registry requires an injected runtime factory so the host assigns a distinct X11 display and isolated desktop process to each workspace. It has no unsafe default factory that could make two workspaces control the same `DISPLAY`; replacement runtimes are blocked until the previous display cleanup finishes.

The local stdio entrypoint and private HTTP preview each inject one explicit local runtime. The preview token is fixed and single-workspace; it does not currently provide per-user identity claims. The runtime registry is a code-level isolation primitive, not a Codespaces provisioner.

## What is not implemented yet

- Provisioning and lifecycle management for a distinct Codespace/desktop process and X11 display per workspace.
- A production per-user/workspace credential lifecycle that binds each credential to one server-owned workspace, expiry, and scopes. The new remote MCP OAuth source currently binds tokens to a verified MouseClick user, but not yet to a provisioned workspace.
- Revocation wiring that closes a workspace runtime when the workspace is stopped or deleted.
- An authenticated live viewer and screenshot evidence history.

Until these exist and are tested together, the HTTP preview must remain private and single-workspace. Do not expose it as a public multi-user service.

## Codespace lifecycle control plane

The dashboard already calls account-scoped Worker routes to list, start, and stop Codespaces. The Worker uses the selected linked GitHub account and checks MouseClick session ownership before calling GitHub. The new-workspace form keeps GitHub’s 30-minute default idle timeout until MouseClick verifies that remote desktop and MCP-driven activity resets the timer. Users can choose a shorter or longer timeout in the form.

The MCP runtime currently runs inside the workspace it controls. It must not be the only place that exposes `codespace_stop` and `codespace_start`: stopping that Codespace terminates its own MCP process and connection, so the same endpoint cannot reliably restart it. Lifecycle management must be exposed by a separate, always-available control-plane MCP endpoint that survives workspace shutdown. That endpoint may request the workspace runtime to stop, but must not depend on that runtime to start it again.

Required lifecycle MCP behavior:

1. Expose lifecycle tools only from the separate control-plane MCP endpoint, not from a Codespace-local server. `codespace_start` is now implemented in the remote MCP source; `codespace_stop` is intentionally safe-disabled until runtime save acknowledgement is available.
2. Resolve the MouseClick identity from verified OAuth props. The current start tool additionally checks that the supplied linked GitHub account belongs to that user and that GitHub returns the named Codespace under that account. A server-owned workspace-to-Codespace record is still required before exposing stop or timer tools.
3. Verify account ownership and Codespace ownership before every operation; do not treat caller-supplied account IDs or Codespace names as authorization.
4. Stop only the Codespace. Never delete it as part of pause/stop. Report that saved changes are retained but storage continues to count.
5. Start the same stopped Codespace and report GitHub quota/payment errors without silently creating a replacement Codespace.
6. Use idempotent handling for already-stopped/already-running states, bounded rate limits, audit events, and explicit status polling for asynchronous transitions.
7. When a workspace is stopped or deleted, revoke/expire its MCP credentials and close its local browser/desktop runtime only after in-flight operations are safely drained. Starting it again provisions a fresh runtime for the same persistent Codespace.
8. GitHub App permissions must include repository `Codespaces: write` for creation and `Codespaces lifecycle admin: write` for start/stop. Missing permission must produce a clear, non-retrying error.

This separation is necessary for ChatGPT and other remote MCP clients to pause a Codespace and later resume it even though the workspace-local MCP process is offline.

## Required isolation invariants

1. Never trust a caller-supplied user or workspace ID. Resolve identity from verified token claims and server-side ownership records.
2. Use a server-owned globally unique workspace ID, not a GitHub Codespace name alone, as the runtime registry key.
3. A runtime factory must assign a unique display and isolated desktop process to each workspace; never fall back to a shared process-wide `DISPLAY` for registry-managed runtimes.
4. A browser page, URL, WebMCP tool definition, or MCP tool argument cannot select or override the authenticated runtime.
5. Only the same user/workspace pair resolves to the same runtime; different users never share one, even when workspace IDs match.
6. Revoking a user's credential or stopping/deleting their workspace closes only that user's runtime after in-flight operations finish.
7. Capacity limits fail closed instead of reusing another workspace's runtime.

## FastMCP integration

`createMouseClickServer` receives either one explicit local runtime or a runtime resolver. Every browser/desktop tool calls that resolver from the current FastMCP request context; no tool accepts a user/workspace ID as an authorization input.

The private HTTP preview can be configured with trusted token claims for one local runtime. This is not a production per-user token issuer. A future host must supply a real verifier, server-side workspace ownership checks, and a registry whose runtime factory provisions isolated Codespaces/displays.

## Verification required before accepting this phase

- The same user and workspace resolve to the same browser, desktop, and queue.
- A different user is given a separate runtime even when the workspace ID is identical.
- Revoking one user's credential does not affect another user's separate runtime.
- Two different workspaces receive different browser objects, operation queues, and X11 displays.
- Browser and desktop operations serialize within one workspace but can proceed independently across workspaces.
- A failed operation releases the queue; runtime shutdown waits for active work and closes resources exactly once.
- Missing authentication, missing `mcp` scope, missing identity claims, and mismatched factory identities fail closed.
- MCP tools resolve runtime only from verified user/workspace claims; input arguments cannot switch users or workspaces.


## Session timer and safe shutdown

The session timer design is documented in [session-timer-and-graceful-stop.md](./session-timer-and-graceful-stop.md). The deadline must be enforced outside the Codespace, using a SQLite-backed Durable Object Alarm on Cloudflare Free rather than a timer running inside the Codespace.

Expiry must not call GitHub Stop immediately. It first blocks new workspace operations, drains in-flight work, requests a filesystem save without Git commit/push, and waits for a verified acknowledgement from the exact workspace runtime. Only then may the control plane stop the Codespace. If the runtime or save acknowledgement is unavailable, the state becomes `needs_attention`; the environment is not force-stopped and MouseClick must not claim the work was saved.

This flow is still a design gate, not an implemented feature. It depends on the separate authenticated control-plane MCP endpoint and per-user runtime control channel described above. Do not expose timer controls as operational until those components and end-to-end tests exist.


## Separate OAuth-protected remote MCP Worker

A separate Worker entrypoint now exists at `worker/src/mcp-worker.ts`. It uses Workers OAuth Provider for OAuth 2.1 authorization and the Agents SDK stateless `createMcpHandler`. OAuth props contain the verified MouseClick `userId`; tool inputs cannot select another user. GitHub account tokens are queried with both `accountId` and the verified `userId`, and Codespaces are read/started through the selected user's GitHub token.

Current remote tools:
- `mouseclick_github_accounts`
- `codespaces_list`
- `codespace_start`
- `codespace_stop` is a deliberate safe-disabled response and does not call GitHub.

The new Worker requires its own OAuth KV binding, the existing D1 database, the same GitHub app secrets, and explicit URL configuration. It has not been deployed or live-tested. See [remote-mcp-oauth.md](./remote-mcp-oauth.md).

The timer tools remain withheld until the runtime save-and-acknowledgement bridge exists. A timer that merely counts down but cannot safely stop the Codespace would misrepresent the agreed behavior.
