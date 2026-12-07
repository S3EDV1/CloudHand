# MouseClick architecture

## Product boundary

MouseClick controls a cloud-hosted Linux workspace. It must never silently attach to, inspect, or control the user's personal computer.

## Current implementation

Dashboard / Browser
  -> GitHub OAuth + same-origin control-plane API
  -> Portable Node.js control plane (Node 24.15+)
     -> SQLite database / numbered migrations
     -> linked GitHub accounts and Codespaces API
     -> session management / audit history
     -> static multilingual dashboard
     -> one private Codespace workspace (per preview)
        -> FastMCP TypeScript server
           -> request-scoped runtime resolver
           -> stdio (default) / authenticated Streamable HTTP preview
        -> WorkspaceRuntime
           -> per-workspace OperationQueue
           -> BrowserSession (Playwright + Chromium)
           -> DesktopSession (Xvfb + XFCE + x11vnc + noVNC)
           -> mouse, keyboard, screenshots

The Cloudflare Worker is an optional control-plane adapter. It does not host a persistent Linux desktop, X11, Chromium, or the long-running FastMCP workspace process.

## MCP framework decision

The redesign adopts Prefect's official TypeScript counterpart, @prefecthq/fastmcp-ts, rather than porting the application to Python. The current browser, desktop, and portable control-plane code is TypeScript/Node, and FastMCP TS is the matching framework. The framework handles MCP protocol/server lifecycle; it does not provide MouseClick's per-user isolation or workspace ownership checks.

- stdio remains the default for a local MCP host running in the same workspace.
- Authenticated Streamable HTTP is available as a private, single-workspace preview using a fixed-expiry bearer token.
- The remote endpoint validates the bearer token, Host, optional Origin, request size, and per-process rate limit.
- Do not expose this preview publicly or share its token between users.
- The dashboard does not yet manage MCP credentials. Persistent user/project/workspace-bound credentials are a later phase.

## Isolation model

The current branch removes the process-global browser/page and desktop-operation lock. Each WorkspaceRuntime owns its own browser, desktop adapter, display configuration, and FIFO operation queue. WorkspaceRuntimeRegistry keys authenticated runtimes by the verified pair `(userId, workspaceId)`, so two users can never resolve the same runtime even if their workspace identifiers collide. The registry caps active runtimes and supports deterministic close/cleanup. There are no teams, shared projects, memberships, or role-based access.

The stdio entrypoint and private HTTP preview still inject one explicit local/single-workspace runtime. The authenticated runtime resolver requires verified `mcp`, `userId`, and `workspaceId` claims and creates a user-scoped runtime. The current fixed preview token is not a production per-user credential issuer. This branch is therefore not yet ready for public hosting.

The target model is:

- Each user-owned workspace receives its own isolated runtime and browser/desktop instance, provisioned through the linked GitHub account that owns and pays for its Codespace.
- Every MCP credential is verified and bound to one MouseClick user, their workspace, expiry, and allowed scopes.
- Every tool derives user and workspace identity from verified authentication claims; caller-supplied IDs alone never grant access.
- Projects and workspaces are private to their owning user. Cross-user sharing is not supported.
- Viewer access is a separate short-lived credential and cannot imply MCP write permission.
- Revoking a user's token or workspace stops future access and closes that user's corresponding runtime resources.

## Codespace lifecycle and compute conservation

GitHub App permissions must distinguish Codespaces creation from lifecycle control: creation requires repository `Codespaces: write`, while start/stop requires repository `Codespaces lifecycle admin: write`. The app must request only the permissions needed for the selected features; if lifecycle permission is missing, MouseClick must show a permission error and must not retry with broader credentials.

The dashboard can list a user's Codespaces and request start, stop, or explicit deletion through the selected linked GitHub account. Stop is the normal pause action: GitHub stops running processes and preserves saved workspace changes for a later start. Stop does not delete the Codespace. A stopped Codespace no longer consumes compute, but it continues to consume storage until it is deleted.

New Codespaces keep GitHub’s 30-minute default idle timeout until MouseClick verifies that remote desktop and MCP-driven activity resets the timer. The user can choose a shorter or longer timeout when creating a workspace. GitHub's platform maximum lifetime is 12 hours per running session, regardless of activity; users may need to restart and reconnect after that limit.

MCP lifecycle tools (for example, `codespace_stop` and `codespace_start`) are not available yet. They must not be implemented as arbitrary GitHub calls or trust caller-supplied Codespace names. Before exposing them, the production MCP credential issuer and control-plane bridge must bind every request to a verified MouseClick user, linked GitHub account, and owned workspace; the bridge must enforce ownership, expiry, rate limits, and audit events. A stop request must never imply deletion. Starting a stopped environment must restore the same Codespace and saved workspace, subject to GitHub quota and billing availability.

## Five reference repositories

The reviewed practices and explicit non-adoptions are recorded in [docs/reference-review.md](reference-review.md).

- FastMCP: framework and protocol lifecycle, using the official TypeScript counterpart.
- CLI-Anything: structured command design, discoverability, deterministic output, and end-to-end verification when a CLI is useful. Do not create a duplicate CLI without a demonstrated need.
- fast-anything: benchmark first and optimize only measured bottlenecks.
- rust-anything: behavior capture/replay as a safety net for future runtime migrations.
- Awesome-Rust-Cli-Tools: reference catalog only when a specific Rust CLI need is justified.

Do not port the project to Rust or Python just to match a reference repository. The current work is I/O-bound browser/desktop control; a language rewrite requires benchmark evidence and a migration plan.

## WebMCP boundaries

Dashboard WebMCP tools are a browser-native surface for browser-integrated/in-page agents only. They are not automatically forwarded to a remote MCP client. FastMCP remains the authoritative server-side interface for remote clients; management operations must be exposed there separately through the same authorization policy used by the dashboard API.

WebMCP is a page-level API that complements the FastMCP server. The dashboard uses native `document.modelContext` to register read-only account and private-workspace summaries only after the control plane confirms a live authenticated session. It unregisters those tools when the auth mode changes and revalidates the user plus linked-account set before every tool read. The browser runtime exposes a discovery-only MCP tool for the active page; the discovered metadata is origin-checked, size-bounded, and treated as untrusted.

No website-provided tool can call MouseClick management APIs. Site annotations are informational only and are never authorization decisions. Every external website tool execution will require a trusted one-time dashboard confirmation; site-provided read-only/consequential annotations never bypass approval. Execution remains blocked until that confirmation path is implemented. If `document.modelContext` is unavailable, Playwright/DOM and desktop tools remain the fallback. No WebMCP polyfill, MCP-B bridge, or React dependency is added in this phase; the dashboard remains dependency-free.

The WebMCP Community Group report is a draft, not a W3C Standard. Use `document.modelContext` (not the removed `navigator.modelContext`) and feature-detect the API.

## Human viewer and evidence (not implemented yet)

- The dashboard should show a selected cloud workspace through an authenticated, short-lived WebSocket/noVNC viewer.
- Viewer tickets must be single-purpose, user/workspace-bound, expiring, and revocable. Never place reusable credentials in URLs.
- Show an observation indicator and immediate pause/disconnect controls.
- Store actual before/after PNGs with task/action ID, workspace, timestamp, and verification state.
- Do not claim visual verification unless the screenshot or resulting state was actually inspected.
- Treat screenshots as sensitive data: no image bytes or secrets in logs, enforce access control, and define retention/deletion before public beta.

## Browser and desktop safety

- Playwright DOM actions remain preferred for web pages; raw desktop coordinates are for applications without useful DOM controls.
- Do not add an unrestricted shell-execution MCP tool.
- URL string checks alone are not sufficient SSRF protection. Harden DNS answers, IPv4/IPv6, redirects, subresources, downloads, and container egress at the network boundary.
- Review Chromium sandboxing, Xauthority, VNC binding/passwords, process lifecycle, and an emergency stop.
- Gemini vision is explicit opt-in; screenshots are not uploaded by default. Free-tier quotas and data terms are not guaranteed.

## Platform and billing constraints

GitHub Codespaces is a development environment with quotas and automatic stopping, not a free permanent VPS. Each user's Codespaces usage belongs to that user's GitHub account and is subject to GitHub's own quotas and billing. MouseClick must not pay for user compute or silently enable paid billing.

## Delivery and release policy

The full phased plan is in docs/superpowers/plans/2026-12-07-mouseclick-fastmcp-redesign.md, with acceptance criteria in docs/superpowers/specs/2026-12-07-mouseclick-fastmcp-redesign.md.

No merge or production deployment until the independent validation report, live integration tests, UI evidence, and security review pass. Owner approval is required separately.
