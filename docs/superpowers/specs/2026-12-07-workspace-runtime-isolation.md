# Workspace runtime isolation design

## Problem

The current browser and desktop adapters keep mutable process-wide state. A single browser/page/context and a single operation queue are shared by every MCP tool call. That is acceptable only for one private workspace. It is not safe or scalable for multiple users or workspaces: browser state can cross workspaces, and one workspace can block every other workspace.

## Required invariants

1. Every workspace has one runtime identity: its globally unique workspaceId. Multiple authorized team members share that same workspace runtime.
2. No MCP argument, page-provided WebMCP tool, or browser URL can choose or override the authenticated runtime identity.
3. Every runtime owns its browser instance/context/page, desktop adapter, display configuration, and operation queue.
4. Browser and desktop operations for the same workspace share one queue because they may control the same virtual desktop. Different workspaces never share a queue.
5. A browser session is created lazily and closed deterministically. Closing a workspace waits for in-flight work, then closes its browser/context and desktop resources.
6. The default stdio process may create one explicit local runtime for development. It must not silently become a shared runtime for authenticated remote clients.
7. The authenticated HTTP server resolves a runtime from verified FastMCP auth claims. Until that verifier is implemented, the HTTP preview remains private and single-workspace.
8. A workspace stop closes its runtime and rejects new operations. Revoking one member's access blocks that member but does not close a runtime still used by other members.

## Proposed modules

### OperationQueue

A small per-runtime serial queue with:
- FIFO execution;
- run(operation) and close() semantics;
- no module-level singleton;
- no nested run() calls. Composite operations such as desktop observation use private unlocked methods inside one queue operation.

### BrowserSession

A class that owns exactly one Playwright browser/context/page. It receives its queue and a browser-launch function through constructor injection so tests can use fake browsers. Public operations acquire the runtime queue. Internal unlocked methods are callable only while already holding the queue.

### DesktopSession

A class that receives the same queue and an explicit display configuration. Every execFile call sets its own DISPLAY value instead of relying on a process-global environment mutation. Screenshot and size reads use private unlocked helpers so observeDesktop can capture both atomically in one queue operation.

### WorkspaceRuntime

Owns one OperationQueue, one BrowserSession, and one DesktopSession. It exposes the workspace identity as immutable metadata and a deterministic close().

### WorkspaceRuntimeRegistry

Maps one authorized workspaceId to one shared runtime. The registry:
- rejects blank identities;
- never accepts a user-supplied runtime key without authorization;
- returns the same runtime for every authorized member of the same workspace;
- relies on a required membership/role authorizer before each runtime lookup;
- supports explicit close by workspace stop; revoking one member's access must not close a runtime still used by other members;
- has a configurable maximum active-runtime count and fails closed when capacity is reached rather than silently reusing another runtime.

## FastMCP integration

createMouseClickServer receives a runtime resolver. Each browser/desktop tool resolves the runtime from the current authenticated request context, not from an input parameter. The local stdio server injects one explicit local runtime. The private HTTP preview continues to use one local runtime until Phase 3 adds a verifier and claims-bound resolver.

Management APIs and browser tools share the same authorization policy in later phases. No browser page, external website tool, or WebMCP metadata can choose a runtime.

## Concurrency and lifecycle

- Browser and desktop actions inside one workspace serialize through the same queue.
- Different workspaces can operate concurrently.
- Composite desktop observation captures screenshot and dimensions in one queue operation.
- Browser close, runtime close, and workspace stop are idempotent. Membership revocation is enforced by the authorizer on every request.
- A failed operation always releases the queue.
- No mutable browser/page/display object is exported as a process-wide singleton.

## Tests required before accepting Phase 2

1. Two runtimes create distinct browser instances, contexts, pages, displays, and queues.
2. Concurrent operations in one runtime execute FIFO and never overlap.
3. Operations in different runtimes can overlap.
4. A failing operation releases the queue so the next operation runs.
5. Closing one runtime does not close another runtime's browser or interrupt its queue.
6. Runtime close waits for in-flight work and is idempotent.
7. Composite desktop observation cannot interleave with a mouse/keyboard action in the same workspace.
8. A user without current workspace membership cannot resolve a runtime; revoking one member does not close the shared runtime for other members.
9. MCP tools resolve runtime only from verified context; passing a different workspace ID in tool input cannot switch runtime.
10. Local stdio uses an explicit local runtime and does not expose a shared remote runtime.

## Out of scope for this phase

- Creating or starting Codespaces.
- Persistent MCP credentials and claim verification (Phase 3).
- Project membership and role policy (Phase 4).
- Live viewer and evidence persistence (Phase 5).
- Network egress/SSRF and Chromium sandbox hardening (Phase 6).

## Acceptance

Two different workspace runtimes have no shared mutable browser, desktop, or queue state. Every tool operation is bound to a runtime resolved from verified user/workspace claims plus a current membership authorizer. Authorized members of the same workspace share one runtime. Isolation, concurrency, revocation, and cleanup tests pass.
