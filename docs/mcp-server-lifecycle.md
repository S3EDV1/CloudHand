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
- A per-user credential issuer that binds credentials to one MouseClick user, their workspace, expiry, and scopes.
- Production per-user credential issuance/revocation and server-side workspace ownership checks.
- Revocation wiring that closes a workspace runtime when the workspace is stopped or deleted.
- An authenticated live viewer and screenshot evidence history.

Until these exist and are tested together, the HTTP preview must remain private and single-workspace. Do not expose it as a public multi-user service.

## Required isolation invariants

1. Never trust a caller-supplied user or workspace ID. Resolve identity from verified token claims and server-side ownership records.
2. Use a server-owned globally unique workspace ID, not a GitHub Codespace name alone, as the runtime registry key.
3. A runtime factory must assign a unique display and isolated desktop process to each workspace; never fall back to a shared process-wide `DISPLAY` for registry-managed runtimes.
4. A browser page, URL, WebMCP tool definition, or MCP tool argument cannot select or override the authenticated runtime.
5. All members of one authorized shared workspace resolve to the same runtime; different workspaces never share one.
6. Removing one member revokes only that member's access. Stopping/deleting the workspace closes the shared runtime after in-flight operations finish.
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
