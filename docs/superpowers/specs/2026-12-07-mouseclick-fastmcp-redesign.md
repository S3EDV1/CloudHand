# MouseClick FastMCP architecture redesign

Date: 2026-12-07
Status: implementation direction accepted by repository owner; not a release approval.

## Intent

Turn MouseClick from a prototype with a stdio MCP server and a separate dashboard/control-plane into a self-hostable cloud-computer platform for individual users. Each AI assistant controls only the private cloud workspace owned by its authenticated user. The human can inspect that same workspace through a separately authenticated live viewer and review real screenshot evidence. There is no team or shared-workspace feature.

## Product invariants

- Never control or capture the user's personal computer.
- GitHub is the only identity provider. Each linked GitHub account remains independently scoped.
- GitHub Codespaces compute and storage are charged to the individual GitHub account owner under GitHub's own limits. MouseClick must not pay for users or bypass quotas.
- Free-tier-first. No paid API or service is required. Gemini vision remains explicit opt-in and is not described as guaranteed free or unlimited.
- Multi-tenant access is denied by default. Authentication is not authorization.
- Browser, desktop, screenshots, viewer streams, and persisted files are scoped to one user and that user's workspace.
- No production-readiness claim until negative cross-tenant tests, real OAuth/Codespaces tests, viewer tests, and security review pass.
- No PR merge or production deployment without owner approval.

## Architecture decision

Use Prefect's official FastMCP TypeScript counterpart, `@prefecthq/fastmcp-ts`, as the MCP application layer. The Python `fastmcp` project is the original framework; Prefect explicitly provides the TypeScript counterpart built on the official MCP TypeScript SDK. Keep TypeScript because the current browser/desktop adapters, Node control plane, tests, and Codespaces image are TypeScript/Node-based. Do not rewrite to Python solely to use the Python package.

FastMCP must not be treated as the security boundary by itself. Use its authentication hooks and per-tool authorization checks together with MouseClick's persistent token/session database and workspace ownership checks. Verify the exact installed FastMCP version and APIs against its matching documentation and conformance tests before migration.

## System boundaries

1. **Dashboard and control plane**: GitHub OAuth, linked accounts, repositories, Codespaces lifecycle, private user-owned workspace metadata, MCP credential issuance/revocation, viewer ticket issuance, activity and evidence metadata.
2. **Workspace runtime**: one isolated Linux Codespace/runtime per user-owned workspace, containing the FastMCP server, Playwright browser context, X11 desktop, screenshot capture, and workspace files. Runtime credentials are short-lived and bound to one user and one workspace.
3. **MCP transport**: stdio for local/private compatibility and authenticated Streamable HTTP for remote clients. Every remote request is authenticated and authorized before a tool runs. No shared process-global browser/desktop state across tenants.
4. **Human viewer**: authenticated, short-lived, workspace-bound WebSocket/noVNC access with explicit connect/disconnect and revocation.
5. **Evidence**: actual before/after PNGs with workspace/task/action IDs, timestamps, capture source, and verification status. No image bytes or credentials in logs.

## Authorization model

- MouseClick user identity is distinct from GitHub identity and workspace ownership.
- Every project and workspace is private to one MouseClick user. Cross-user sharing, invitations, memberships, and roles are not supported.
- A workspace belongs to one MouseClick user and one linked GitHub account/Codespace identity.
- MCP credentials are hashed at rest, shown only once, expiring, revocable, and scoped to one user, workspace, and allowed actions.
- Every MCP tool resolves the authenticated user and workspace from verified claims/database ownership state. Never trust caller-supplied user IDs or workspace IDs without an ownership check.
- Each workspace runtime has its own browser/desktop process and lifecycle. Locks are per workspace, never used as a substitute for tenant isolation.
- Viewer tickets are short-lived, single-purpose, workspace-bound, and revocable. No long-lived viewer token in a URL or logs.

## Five reference repositories: how they influence the design

- **FastMCP / FastMCP TS**: primary MCP server framework and transport/auth lifecycle. Use the official TypeScript counterpart to keep the current stack.
- **CLI-Anything**: adopt agent-friendly command design where a CLI is useful: structured JSON, discoverable help, deterministic commands, real backend operations, and end-to-end validation. Do not replace the MCP interface with a parallel CLI without a demonstrated user need.
- **fast-anything**: profile before optimizing. Do not rewrite the project or hot paths in Rust without reproducible evidence that a specific deterministic function is a bottleneck.
- **rust-anything**: preserve behavior during any later language/runtime migration through recorded inputs/outputs, errors, and replay gates. Apply the compatibility-testing principle now; do not port to Rust by default.
- **Awesome-Rust-Cli-Tools**: reference only when a concrete Rust CLI/tooling need exists. No automatic Rust dependencies or wholesale port.

Karpathy-inspired project rules remain: think before coding, simplicity first, surgical changes, goal-driven execution, reproducible experiments, and no performance claims without measurements.

## Migration strategy

- Preserve working behavior and contracts first. Build compatibility tests for all existing MCP tools and dashboard/control-plane APIs.
- Introduce FastMCP TS behind a new server factory; migrate tool-by-tool while retaining the existing stdio entrypoint until compatibility is proven.
- Add authenticated Streamable HTTP using Fastmcp's supported transport and a persistent MouseClick verifier. Do not expose the endpoint before authentication, token revocation, origin/host protections, rate limits, and cross-tenant tests are in place.
- Refactor browser and desktop modules from process-global singletons into explicit user/workspace-scoped runtime objects. The runtime registry key must include both verified user ID and workspace ID.
- Extend the database with user-owned workspace bindings, scoped MCP credentials, viewer tickets, tasks, evidence metadata, and retention state. Add migrations and cross-user ownership-negative tests; do not add team or membership tables.
- Add authenticated viewer proxy and screenshot/evidence timeline only after runtime isolation is established.
- Keep Cloudflare Worker as an optional adapter. The portable self-hosted Node control plane remains supported; do not run persistent Linux/X11/Chromium workloads inside Workers.
- Retire the old MCP SDK server wiring only after FastMCP compatibility tests and both stdio/HTTP integration tests pass.

## Non-goals

- No automatic migration to Python or Rust.
- No copying reference repositories wholesale or adding their tools as runtime dependencies.
- No shared global browser or desktop session.
- No public anonymous MCP endpoint.
- No paid hosted gateway or metered API requirement.
- No fake demo data presented as live account/workspace state.

## Acceptance criteria

1. Existing browser and desktop MCP tool names, schemas, return types, and image content remain compatible unless a documented versioned change is necessary.
2. FastMCP stdio and Streamable HTTP both work; remote HTTP rejects missing, invalid, expired, revoked, wrong-audience, and wrong-workspace credentials.
3. Cross-user tests prove user A cannot list, invoke, observe, screenshot, view, or mutate user B's resources.
4. Ownership tests prove every API, MCP, and viewer operation is restricted to the authenticated resource owner.
5. Browser and desktop state are isolated per workspace and cleaned up on revoke/stop/expiry.
6. Live viewer connect, pause/resume, disconnect, expiry, and revocation work; cross-workspace WebSocket attempts fail.
7. Evidence stores actual captured before/after images and truthful metadata; no generated placeholder images.
8. GitHub OAuth, token refresh/revocation, linked accounts, and Codespaces lifecycle have live tests in a user-controlled GitHub App test environment. Mocks are labeled as mocks.
9. Dashboard flows work with real backend data, are responsive, keyboard accessible, and have loading/empty/error/permission states in all five supported languages.
10. CI runs type checks, unit tests, integration/security tests, container build/smoke tests, FastMCP conformance tests, and dependency/security checks on the exact release candidate.
11. No unresolved critical/high security finding; docs and UI accurately describe free quotas, persistence, privacy, and limitations.


## WebMCP integration (dual surface)

WebMCP complements FastMCP; it does not replace the MCP server, remote MCP transport, or Playwright fallback. The current WebMCP Community Group report is a draft, not a W3C Standard. Use the current API shape and feature-detect it rather than assuming browser support.

### MouseClick dashboard surface

- Dashboard WebMCP tools are exposed to browser-integrated or in-page agents operating in that browser context. They do not automatically become tools for a remote MCP client connected to MouseClick.
- FastMCP remains the authoritative server-side interface for remote AI clients. MouseClick management operations must be exposed through FastMCP separately and must call the same server-side authorization policy as the dashboard API.

- The dashboard may register a deliberately small set of page tools through `document.modelContext.registerTool()` after the user is authenticated and the backend is in live mode.
- Dashboard tools are scoped to the signed-in MouseClick user and that user's private workspaces. They must call the same server-side ownership policy as the dashboard API; browser-side checks are not security.
- First release exposes read-only discovery/status operations only. No GitHub account linking, Codespaces create/start/stop, token issuance/revocation, role changes, or destructive actions are exposed until a trusted user-confirmation flow is implemented and tested.
- Do not expose demo/sample data as real tools. Registration is removed or disabled when the user signs out or authorization context changes.
- The dashboard is plain HTML/JavaScript; do not add React WebMCP hooks or an MCP bridge that duplicates FastMCP.

### External website surface

- The workspace browser detects `document.modelContext` in the active page and calls `getTools()` to discover tools. Discovery is limited to the active document and same-origin descendants by default; do not widen `fromOrigins` without a reviewed need.
- Preserve each discovered tool's page origin, current page identity, name, description, input schema, and annotations as untrusted metadata. Bound the number and size of discovered tools and schemas.
- Re-discover immediately before execution and reject stale tools, page navigation, changed origins, invalid inputs, and tools that no longer exist.
- Treat every website-provided description, schema, annotation, and result as untrusted content. In particular, never rely on a website's `readOnlyHint` or `consequentialHint` as an authorization decision; a malicious page can mislabel a consequential action.
- No website-provided tool may call MouseClick account, project, workspace, credential, or viewer-management APIs. Website tools execute only inside the active page's own browser context.
- Every external website tool execution requires a trusted, one-time MouseClick confirmation flow outside the untrusted page. Site-provided annotations cannot bypass confirmation, even when a tool claims to be read-only. Until that flow exists, external WebMCP discovery is read-only and execution is blocked. Existing Playwright/DOM and desktop controls remain the fallback for unsupported pages, not a bypass for consent.
- Never pass external page tool definitions into the dashboard's privileged tool registry or merge them with MouseClick management tools.

### Compatibility and dependencies

- Prefer native `document.modelContext` with feature detection and graceful fallback. Do not use the removed/deprecated `navigator.modelContext` except where a specifically tested older browser compatibility shim requires it.
- No WebMCP npm dependency is approved by this architecture decision. The WebMCP-org repository is a package catalog, not a requirement to install its entire bridge stack. Avoid `@mcp-b/global` because it introduces a second MCP bridge beside FastMCP; avoid React packages because the dashboard is dependency-free vanilla JS. Revisit the official `@w3c/webmcp-polyfill` or upstream `webmcp-types` only if browser compatibility or type safety cannot be met without them, and seek owner approval before adding a dependency.
- If native support is unavailable, MouseClick continues to use existing Playwright DOM automation and desktop controls without breaking the browser session.

### WebMCP acceptance tests

1. Dashboard registers only read-only, authenticated, server-authorized tools; sign-out and auth-context changes remove them.
2. Preview/demo mode never exposes fake data through WebMCP.
3. Browser discovery reports unsupported cleanly when `document.modelContext` is absent.
4. Discovery preserves origin and rejects malformed, oversized, duplicate, or excessive tool metadata.
5. Execution re-discovers and validates the selected tool against the current page and origin.
6. Untrusted tool descriptions/results cannot grant MouseClick management permissions or bypass user confirmation.
7. Cross-origin frames are not queried unless explicitly allowed by a reviewed policy; no tool data crosses workspace or tenant boundaries.
8. Unsupported WebMCP falls back to the existing Playwright/desktop path without changing existing MCP tool contracts.

## Constraints and implementation calls

- Keep the current TypeScript stack and use `@prefecthq/fastmcp-ts`, not the unrelated third-party `fastmcp` TypeScript package.
- Pin the FastMCP version after checking its current package metadata, peer/dependency compatibility, Node engine, and license.
- The existing self-hosted control plane requires Node 24.15+ for built-in SQLite; the workspace MCP runtime currently targets Node 22+. Keep these runtime requirements explicit unless testing proves they can be unified.
- Do not store raw GitHub tokens, MCP credentials, viewer tickets, cookies, or screenshots in logs or test artifacts.
- Preserve PRs #8–#14 as historical review branches for now. The redesign branch will target `main`; do not merge or close the old PRs automatically.
