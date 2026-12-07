# MouseClick architecture

## Product boundary

MouseClick controls a cloud-hosted Linux environment. It must never silently attach to, inspect, or control the user's personal computer.

## Target architecture

```text
AI assistant / MCP host
        |
        | MCP stdio (initial) / authenticated remote transport (later)
        v
MouseClick MCP server
        |
        +-- Browser engine: Playwright + Chromium
        |
        +-- Desktop engine (planned): X11 display + XFCE
        |       +-- mouse and keyboard adapter
        |       +-- screen capture
        |       +-- noVNC viewer for the human
        |
        +-- Workspace volume (planned): files and browser profile
        |
        +-- Safety policy: destination checks, action boundaries, audit events
```

## Delivery phases

### Phase 0 — Repository foundation (current)

- TypeScript MCP server over stdio.
- Isolated Playwright browser session.
- Navigation, click, fill, keyboard, state, screenshot, and close tools.
- Basic HTTP(S)-only URL validation and blocking of common private/local IPv4 destinations.
- Type checking, unit tests, and GitHub Actions CI.

### Phase 1 — Visible browser session (experimental prototype implemented)

- Implemented in the experimental Dev Container: XFCE + Xvfb + x11vnc + noVNC.
- The VNC server binds to loopback and requires a password; the forwarded 6080 port is configured as private. Xvfb uses a per-session Xauthority cookie rather than disabling access control.
- The browser can run headed on the virtual display with `CLOUDHAND_HEADLESS=false`.
- This is a development preview, not a production desktop gateway. Authentication, per-user isolation, and remote viewer lifecycle management remain unimplemented.

### Phase 2 — Desktop control and visual observation (prototype tools implemented)

- Implemented tools for pointer movement, left/middle/right click, bounded scrolling, text input, key presses, screen dimensions, and full desktop screenshots.
- Added `desktop_observe`: returns a real desktop PNG and can optionally request a visual description from Gemini when cloud vision is explicitly enabled.
- The Gemini integration uses the free-tier-listed `gemini-3.1-flash-lite` model, a 5 MiB image cap, a 30-second request timeout, and a 512-token output cap. It does not provide guaranteed free/unlimited quota.
- Cloud image upload is disabled by default and requires both `GEMINI_API_KEY` and `MOUSECLICK_ENABLE_CLOUD_VISION=true`.
- The noVNC preview remains a private Codespaces port, not a production authenticated dashboard viewer.
- Uses fixed executable names and argument arrays; there is no shell interpolation or unrestricted shell-execution MCP tool.
- Still required: a persistent evidence timeline, automated before/after action orchestration, authenticated dashboard viewer, explicit confirmation hooks for destructive or externally consequential actions, rate limits, and a global stop mechanism.

### Phase 3 — Persistence and recovery

- Persist workspace files and browser profile intentionally.
- Document what survives Codespace stop/rebuild and what does not.
- Add safe restart and cleanup procedures.
- Do not claim durable storage unless it is tested against Codespaces lifecycle events.

### Phase 4 — Hardening and compatibility

- Harden DNS/IP destination checks against IPv6, DNS rebinding, redirects, and alternate encodings.
- Add browser-context isolation and download restrictions.
- Add integration tests against a local fixture site.
- Document supported MCP hosts and transport modes.
- Perform dependency and container security reviews.

## Visual observation and evidence (required product capability)

MouseClick must provide both live human viewing and screenshot-based visual understanding. MouseClick observes only the cloud workspace it created for the signed-in user; it must never capture the user's personal device.

### Observation paths

- **Human live view:** the dashboard can display the selected workspace desktop as a live, authenticated stream. The viewer is bound to one user, one workspace, and one short-lived session; it has explicit connect/disconnect controls.
- **Agent visual input:** the agent can request a fresh desktop frame at any point and receive image bytes plus capture metadata. It can inspect the frame with a vision-capable model when such a model is configured and available.
- **Evidence capture:** before/after screenshots can be attached to an action or task record, with timestamp, workspace ID, action summary, and outcome. The agent must not claim an action succeeded solely because a tool call returned successfully; it should inspect the resulting state when visual verification is relevant.
- **User-visible results:** the dashboard should provide a task activity timeline with the actual captured images, and supported MCP clients should receive image content where the host supports it. Do not claim every MCP host can render images.

### Live observation is not continuous model inference

A live desktop stream for the human does not mean sending every video frame to an AI model. To keep latency, bandwidth, and free-tier usage bounded, agent observation should default to on-demand captures and event-triggered sampling (for example after navigation, a click, a dialog, or an error). Any continuous/high-frequency vision mode must be explicit, rate-limited, measurable, and disabled by default unless the user enables it.

### Privacy and safety requirements

- Show a visible observation indicator while the viewer or agent capture is active.
- Provide immediate pause/stop controls for live viewing and agent observation.
- Never expose a viewer URL or reusable credential as a long-lived secret; use short-lived, workspace-scoped authorization and revocation.
- Do not capture or retain screenshots outside the selected cloud workspace.
- Treat screenshots as potentially sensitive user data: avoid logging image contents, apply access control, and define retention/deletion behavior before public beta.
- Destructive or externally consequential actions still require policy checks/confirmation; visual observation does not grant extra authority.

## Important platform constraint

GitHub Codespaces is not a permanent VM. It has included monthly compute and storage quotas and automatically stops idle environments. The project therefore treats Codespaces as a free development and short-session host, not as an always-on production server.

## Design decisions

- **Playwright before raw desktop coordinates:** DOM locators are more reliable and testable for web tasks. Desktop coordinates are added only for applications that cannot be controlled through browser semantics.
- **One browser session per MCP process:** avoids accidental cross-user session sharing in the prototype. Multi-user hosting is out of scope until authentication and isolation are designed.
- **stdio first:** simplest local MCP transport inside a Codespace. Remote MCP requires a separate authenticated transport and must not be exposed unauthenticated.
- **No unrestricted shell tool:** command execution would grant far more authority than the requested mouse/browser feature and expands the attack surface significantly.
## GitHub identity, dashboard, and Codespaces control plane (open PR stack)

The open PR stack adds a separate Cloudflare Worker control plane and a portable Node.js/SQLite host. The MCP stdio server remains a separate process and is not imported into the Worker runtime. These changes are not merged or deployed as a production service.

Implemented in the open PR stack:
- GitHub App OAuth with state, PKCE S256, browser-binding cookies, short-lived one-time transactions, and callback validation.
- Multiple linked GitHub accounts per MouseClick user.
- Encrypted access/refresh tokens, refresh rotation, token revocation on account unlink, and hashed opaque session cookies.
- Account-scoped repository and Codespaces list/create/start/stop/delete routes.
- Same-origin checks for mutating browser requests, per-user API rate limits, and audit events for Codespaces mutations and account unlink.
- A portable Node.js control-plane host backed by SQLite, applying numbered migrations and enforcing restrictive database file permissions.
- Tenant-scoped active-session listing, revocation of other sessions while preserving the current session, and a latest-50 audit-history API.
- An optional stateless Streamable HTTP MCP preview for one Codespace process, protected by a fixed-expiry bearer token, exact Host validation, optional Origin allowlisting, a 1 MiB body cap, and a per-process request limit. The forwarded port is private. This does not provide control-plane-issued token revocation, team authorization, or cross-user resource sharing.
- A responsive dashboard with Arabic, English, Chinese, Dutch, and Japanese UI. The portable Node host serves it at `/` alongside same-origin API/auth routes; the separate Vercel preview is static and not connected to a live backend. A separately hosted dashboard needs a same-origin API/auth proxy.

Still required before production:
- Live GitHub OAuth, refresh-token rotation, token revocation, and Codespaces lifecycle tests against a configured GitHub App.
- Proxy-aware per-client rate limits for Node-host deployments behind a reverse proxy; the Node host uses its immediate socket peer and does not trust arbitrary client-supplied IP headers.
- An explicit audit-event retention policy and cleanup process; expired OAuth transactions, sessions, and rate-limit buckets are currently cleaned opportunistically.
- Audit-event retention/export policy and complete audit coverage for session-management events.
- Authenticated remote MCP transport with short-lived workspace-scoped credentials, process/resource isolation, origin checks, rate limits, and cross-tenant tests. Do not expose the current stdio server over HTTP as-is.
- Team/project sharing authorization and manager-defined roles.
- An authenticated desktop viewer, evidence timeline, and tested Codespaces desktop lifecycle.
- Browser destination hardening for IPv6, DNS rebinding, redirects, and alternate encodings, plus download restrictions.
- Production deployment, operational monitoring, backup/restore, and documented recovery.

The current implementation is a development preview, not a multi-user production service. See [GitHub authentication and Codespaces integration](github-auth-codespaces.md) and [backend security status](backend-security-status.md).
