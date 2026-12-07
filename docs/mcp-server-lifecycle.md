# MCP server lifecycle and workspace isolation

## Current runtime model

The FastMCP server exposes browser and virtual-desktop tools. The current redesign separates server construction from runtime ownership:

- `WorkspaceRuntime` owns one Playwright browser session, one desktop adapter, and one shared FIFO operation queue.
- `WorkspaceRuntimeRegistry` resolves a runtime by the verified `(userId, workspaceId)` pair and supports per-workspace or per-user cleanup.
- Browser and desktop operations for one workspace serialize together; separate runtimes have separate browser instances and queues.
- A runtime requires an explicit display provider. The registry requires an injected runtime factory so the host must assign a distinct X11 display to every workspace. It deliberately has no unsafe default factory that could make two users control the same `DISPLAY`.
- `createAuthenticatedRuntimeResolver` requires verified MCP authentication, the `mcp` scope, and non-empty `userId` and `workspaceId` claims.

The local stdio entrypoint and private HTTP preview each inject one explicit local runtime. The preview token is fixed and single-workspace; it does not currently provide per-user identity claims. The runtime registry is a code-level isolation primitive, not a Codespaces provisioner.

## What is not implemented yet

- Provisioning and lifecycle management for a distinct Codespace/desktop process and X11 display per workspace.
- A multi-user credential issuer that binds signed or opaque credentials to user, project, workspace, expiry, and scopes.
- Server-side project membership and role checks on every request.
- Revocation wiring that closes a runtime when a GitHub account, workspace, or membership is revoked.
- An authenticated live viewer and screenshot evidence history.

Until these exist and are tested together, the HTTP preview must remain private and single-workspace. Do not expose it as a public multi-user service.

## Required isolation invariants

1. Never trust a caller-supplied user or workspace ID. Resolve identity from verified token claims.
2. A runtime factory must assign a unique display and isolated desktop process to each workspace; never fall back to a shared process-wide `DISPLAY` for registry-managed runtimes.
3. A browser page, URL, WebMCP tool definition, or MCP tool argument cannot select or override the authenticated runtime.
4. A workspace runtime owns its browser, desktop adapter, display provider, and operation queue.
5. Workspace close waits for in-flight operations, rejects new work, and closes browser resources.
6. Different users with the same workspace identifier must never resolve to the same runtime.
7. Capacity limits fail closed instead of reusing another workspace's runtime.

## FastMCP integration

`createMouseClickServer` receives either one explicit local runtime or a runtime resolver. Every browser/desktop tool calls that resolver from the current FastMCP request context; no tool accepts a user/workspace ID as an authorization input.

The private HTTP preview can be configured with trusted token claims for a single runtime. This is not a multi-user token issuer. A future host must supply a real verifier and a registry whose runtime factory provisions isolated Codespaces/displays.

## Verification required before accepting this phase

- Two workspaces receive different browser objects, operation queues, and X11 displays.
- Browser and desktop operations serialize within one workspace but can proceed independently across workspaces.
- A failed operation releases the queue.
- Runtime shutdown waits for active work and closes resources exactly once.
- Missing authentication, missing `mcp` scope, missing identity claims, and mismatched factory identities fail closed.
- MCP tools resolve runtime only from verified context; input arguments cannot switch workspaces.
- The local stdio runtime remains explicit and does not become a shared remote runtime.
