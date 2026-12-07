# Workspace runtime isolation and shared membership

## Problem

The browser and desktop adapters must not keep one process-global mutable browser, display, or operation queue for unrelated workspaces. At the same time, team members intentionally share the same workspace and therefore must operate the same browser and desktop session.

## Required invariants

1. A runtime is owned by a server-created, globally unique `workspaceId`, not by an individual user.
2. Every MCP request must have verified authentication, the `mcp` scope, and a user identity.
3. A server-side membership authorizer must confirm that the authenticated user can access the requested workspace before the runtime registry is queried.
4. Caller-supplied IDs, browser URLs, page-provided WebMCP definitions, and MCP tool arguments cannot override verified identity or bypass membership.
5. All authorized members of one workspace share one runtime. Different workspaces never share browser, desktop, display, or queue state.
6. Revoking one member blocks only that member's future requests. It must not close a runtime still shared by other members.
7. Stopping/deleting a workspace closes its runtime, rejects new operations, waits for in-flight work, then closes browser and desktop resources.
8. A runtime factory must assign a distinct X11 display and isolated desktop process to each workspace. The registry has no default runtime factory because falling back to a shared process-wide `DISPLAY` would be unsafe.
9. The default stdio process may create one explicit local runtime for development. It must not silently become a shared remote runtime.

## Proposed modules

### OperationQueue

A small per-workspace serial queue with FIFO execution, `run(operation)` and `close()` semantics, no module-level singleton, and no nested `run()` calls. Composite operations such as desktop observation use private unlocked methods inside one queue operation.

### BrowserSession

Owns one Playwright browser/context/page. It receives its workspace queue and a browser-launch function through constructor injection so tests can use fake browsers. Public operations acquire the workspace queue.

### DesktopSession

Receives the same workspace queue and an explicit display provider. Every `execFile` call sets its own `DISPLAY` value instead of mutating the process environment. Screenshot and size reads use private unlocked helpers so one observation is atomic.

### WorkspaceRuntime

Owns one `OperationQueue`, one `BrowserSession`, and one `DesktopSession`. It exposes immutable workspace identity and deterministic `close()`. The display provider is resolved once a non-empty display becomes available, so a workspace can be created before its virtual display has finished starting. Its optional `closeDisplay` callback stops host-provisioned X11/VNC resources after queued work and browser shutdown finish.

### WorkspaceRuntimeRegistry

Maps a server-owned `workspaceId` to one runtime. It:
- requires an injected runtime factory;
- rejects blank workspace IDs;
- returns the same runtime for all authorized members of that workspace;
- supports explicit close by workspace stop/deletion and waits for display teardown before allowing replacement;
- has a configurable active-runtime limit and fails closed at capacity;
- never closes a shared runtime merely because one user loses membership.

### Authenticated runtime resolver

The resolver reads `userId` and `workspaceId` from verified FastMCP auth claims, requires the `mcp` scope, and calls a server-side membership authorizer before resolving the runtime. The authorizer must check the current membership and role on every tool request. No MCP tool accepts an identity parameter as an authorization substitute.

## Concurrency and lifecycle

- Browser and desktop actions inside one workspace serialize through the same queue.
- Different workspaces can operate concurrently.
- Authorized members of the same workspace intentionally share the browser and desktop state.
- Composite desktop observation captures screenshot and dimensions in one queue operation.
- Browser close, runtime close, and workspace stop are idempotent.
- A failed operation always releases the queue.
- Removing one member does not close the workspace runtime; deleting/stopping the workspace does.

## Tests required before accepting this phase

1. Two authorized members of one workspace resolve to the exact same runtime.
2. A non-member is denied even when they know a valid workspace ID.
3. Revoking one member denies that member's next request but does not close the runtime used by another member.
4. Two workspaces create distinct browser instances, contexts, pages, displays, and queues.
5. Concurrent operations in one workspace execute FIFO and never overlap.
6. Operations in different workspaces can overlap.
7. A failing operation releases the queue so the next operation runs.
8. Closing one workspace does not close another workspace's browser or interrupt its queue.
9. Runtime close waits for in-flight work and is idempotent.
10. Composite desktop observation cannot interleave with a mouse/keyboard action in the same workspace.
11. MCP tools resolve runtime only from verified context and membership; passing a different workspace ID in tool input cannot switch runtime.
12. Local stdio uses an explicit local runtime and does not expose a shared remote runtime.

## Out of scope for this phase

- Creating or starting Codespaces.
- Production credential issuance, rotation, and revocation.
- Production database-backed project membership and role policy.
- Live viewer and evidence persistence.
- Network egress/SSRF and Chromium sandbox hardening.

## Acceptance

Authorized members share one workspace runtime; unauthorized users cannot resolve it; separate workspaces have no shared mutable browser, desktop, display, or queue state; and lifecycle cleanup tests pass.
