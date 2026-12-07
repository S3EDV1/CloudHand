# MCP server lifecycle and workspace isolation

## Current runtime model

The FastMCP server exposes browser and virtual-desktop tools. The current redesign separates server construction from workspace ownership:

- `WorkspaceRuntime` owns one Playwright browser session, one desktop adapter, and one shared FIFO operation queue.
- `WorkspaceRuntimeRegistry` resolves one runtime by a server-owned, globally unique `workspaceId`. All authorized members of that workspace intentionally share the same browser and desktop.
- The runtime registry is not keyed by user. User identity and membership are checked separately before every MCP tool resolves the workspace runtime.
- `createAuthenticatedRuntimeResolver` requires verified MCP authentication, the `mcp` scope, non-empty `userId` and `workspaceId` claims, and a current server-side membership/permission check for every tool call. Read-only tools request `read`; browser/desktop actions and optional Gemini analysis request `control`.
- Viewer access is limited to `read`; editor, manager, and owner roles may be granted `control` by the server-side authorizer. Revoking one member blocks that member's future requests. It must not close a shared runtime while other authorized members still use the workspace. Closing the workspace itself closes its runtime.
- A runtime requires an explicit display provider and optional `closeDisplay` cleanup callback. The registry requires an injected runtime factory so the host assigns a distinct X11 display and isolated desktop process to each workspace. It has no unsafe default factory that could make two workspaces control the same `DISPLAY`; replacement runtimes are blocked until the previous display cleanup finishes.

The local stdio entrypoint and private HTTP preview each inject one explicit local runtime. The preview token is fixed and single-workspace; it does not currently provide per-user identity claims. The runtime registry is a code-level isolation primitive, not a Codespaces provisioner.

## What is not implemented yet

- Provisioning and lifecycle management for a distinct Codespace/desktop process and X11 display per workspace.
- A multi-user credential issuer that binds credentials to a MouseClick user, globally unique workspace ID, expiry, and scopes.
- The production database-backed membership/role authorizer wired into the MCP resolver.
- Revocation wiring that closes a workspace runtime when the workspace is stopped or deleted.
- An authenticated live viewer and screenshot evidence history.

Until these exist and are tested together, the HTTP preview must remain private and single-workspace. Do not expose it as a public multi-user service.

## Required isolation invariants

1. Never trust a caller-supplied user or workspace ID. Resolve identity from verified token claims and a server-side membership lookup.
2. Use a server-owned globally unique workspace ID, not a GitHub Codespace name alone, as the runtime registry key.
3. A runtime factory must assign a unique display and isolated desktop process to each workspace; never fall back to a shared process-wide `DISPLAY` for registry-managed runtimes.
4. A browser page, URL, WebMCP tool definition, or MCP tool argument cannot select or override the authenticated runtime.
5. All members of one authorized shared workspace resolve to the same runtime; different workspaces never share one.
6. Removing one member revokes only that member's access. Stopping/deleting the workspace closes the shared runtime after in-flight operations finish.
7. Capacity limits fail closed instead of reusing another workspace's runtime.

## FastMCP integration

`createMouseClickServer` receives either one explicit local runtime or a runtime resolver. Every browser/desktop tool calls that resolver from the current FastMCP request context; no tool accepts a user/workspace ID as an authorization input.

The private HTTP preview can be configured with trusted token claims for one local runtime. This is not a multi-user token issuer. A future host must supply a real verifier, a database-backed membership authorizer, and a registry whose runtime factory provisions isolated Codespaces/displays.

## Verification required before accepting this phase

- Two authorized members of one workspace resolve to the same browser, desktop, and queue.
- A user without membership is rejected even when the workspace ID is valid.
- Revoking one member does not interrupt another authorized member's active shared workspace.
- Two different workspaces receive different browser objects, operation queues, and X11 displays.
- Browser and desktop operations serialize within one workspace but can proceed independently across workspaces.
- A failed operation releases the queue; runtime shutdown waits for active work and closes resources exactly once.
- Missing authentication, missing `mcp` scope, missing identity claims, and mismatched factory identities fail closed.
- MCP tools resolve runtime only from verified context; input arguments cannot switch workspaces.
