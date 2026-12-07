# Per-user workspace runtime isolation

## Problem

The browser and desktop adapters must not keep one process-global mutable browser, display, or operation queue for unrelated users or workspaces. Every workspace is private to one signed-in user; there is no team sharing.

## Required invariants

1. An authenticated runtime is owned by the verified `(userId, workspaceId)` pair.
2. Every MCP request must have verified authentication, the `mcp` scope, and a user identity.
3. The workspace owner must be confirmed server-side before the runtime registry is queried.
4. Caller-supplied IDs, browser URLs, page-provided WebMCP definitions, and MCP tool arguments cannot override verified identity or bypass ownership checks.
5. Two users never share one runtime, even if their workspace IDs match. Different workspaces never share browser, desktop, display, or queue state.
6. Revoking a user's credential blocks that user's future requests and closes only that user's runtime.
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

Maps the verified `(userId, workspaceId)` pair to one runtime. It:
- requires an injected runtime factory;
- rejects blank workspace IDs;
- returns the same runtime only for the same user and workspace pair;
- supports explicit close by workspace stop/deletion and waits for display teardown before allowing replacement;
- has a configurable active-runtime limit and fails closed at capacity;
- never returns one user's runtime to another user;

### Authenticated runtime resolver

The resolver reads `userId` and `workspaceId` from verified FastMCP auth claims, requires the `mcp` scope, and resolves only that user's runtime. The control plane must verify workspace ownership for every tool request. No MCP tool accepts an identity parameter as an authorization substitute.

## Concurrency and lifecycle

- Browser and desktop actions inside one workspace serialize through the same queue.
- Different workspaces can operate concurrently.
- Different users with the same workspace ID never share browser or desktop state.
- Composite desktop observation captures screenshot and dimensions in one queue operation.
- Browser close, runtime close, and workspace stop are idempotent.
- A failed operation always releases the queue.
- Revoking a user's credential closes only that user's runtime; deleting/stopping a workspace closes its runtime.

## Tests required before accepting this phase

1. The same user/workspace pair resolves to the exact same runtime.
2. A different user is isolated even when they know the same workspace ID.
3. Revoking one user's credential denies that user's next request and does not affect another user's separate runtime.
4. Two workspaces create distinct browser instances, contexts, pages, displays, and queues.
5. Concurrent operations in one workspace execute FIFO and never overlap.
6. Operations in different workspaces can overlap.
7. A failing operation releases the queue so the next operation runs.
8. Closing one user's workspace does not close another user's browser or interrupt its queue.
9. Runtime close waits for in-flight work and is idempotent.
10. Composite desktop observation cannot interleave with a mouse/keyboard action in the same workspace.
11. MCP tools resolve runtime only from verified user/workspace context; passing a different identity in tool input cannot switch runtime.
12. Local stdio uses an explicit local runtime and does not expose a shared remote runtime.

## Out of scope for this phase

- Creating or starting Codespaces.
- Production credential issuance, rotation, and revocation.
- Production database-backed user ownership checks and per-user credential lifecycle.
- Live viewer and evidence persistence.
- Network egress/SSRF and Chromium sandbox hardening.

## Acceptance

Only the owning user can resolve a workspace runtime; separate users and workspaces have no shared mutable browser, desktop, display, or queue state; and lifecycle cleanup tests pass.
