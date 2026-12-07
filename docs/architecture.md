# MouseClick architecture

## Product boundary

MouseClick controls a cloud-hosted Linux environment. It must never silently attach to, inspect, or control the user's personal computer.

## Target architecture

```text
Browser / human
    |
    | HTTPS + HttpOnly session cookie
    v
Cloudflare Worker control plane ---- D1 metadata + encrypted GitHub tokens
    |
    | selected user's GitHub App access token
    v
GitHub API: repositories + Codespaces
    |
    v
GitHub Codespaces Linux desktop
    |
    | authenticated MCP transport (planned)
    v
AI assistant / MCP host
```

The current stdio MCP server remains a separate prototype. Do not import Node.js modules into the Cloudflare Worker runtime.

## Delivery phases

### Phase 0 — Repository foundation

- TypeScript MCP server over stdio.
- Playwright browser automation and desktop control primitives.
- Basic URL validation and GitHub Actions CI.

### Phase 1 — Visible desktop preview (experimental)

- XFCE + Xvfb + x11vnc + noVNC in the Dev Container.
- VNC binds to loopback and requires a password; Xvfb uses a per-session Xauthority cookie.
- This is a development preview, not a production authenticated desktop gateway.

### Phase 2 — Desktop control and visual observation (prototype)

- Mouse, keyboard, scrolling, screen dimensions, and desktop screenshots.
- `desktop_observe` returns a real PNG and can optionally analyze it with Gemini when cloud vision is explicitly enabled.
- No persistent evidence timeline or automated before/after action workflow yet.

### Phase 3 — GitHub identity and Codespaces control plane (open PR)

Implemented on the feature branch:

- GitHub App user authorization using OAuth state and PKCE S256.
- Browser-bound OAuth transaction cookies, short-lived single-use transactions, and callback state validation.
- D1 schema for MouseClick users, multiple linked GitHub accounts, OAuth transactions, and sessions.
- AES-256-GCM encryption of access tokens, refresh tokens, and temporary PKCE verifiers.
- Hashed opaque session tokens and host-scoped HttpOnly/Secure/SameSite=Lax cookies.
- Account-scoped repository listing and Codespaces list/create/start/stop/delete routes.
- Repository access is checked using the selected linked account before a Codespace is created.
- Delete requires an explicit JSON confirmation.

Not yet complete: token refresh and revocation, account unlinking, rate limits, audit logs, idempotency, comprehensive cross-tenant integration tests, real deployment configuration, dashboard UI, and remote MCP authentication. The PR is not deployed or production-ready.

### Phase 4 — Dashboard and authenticated viewer

- Build the responsive dashboard after the control-plane APIs are stable.
- Display linked accounts, repositories, Codespaces, lifecycle state, and usage limits.
- Add a short-lived workspace-scoped viewer authorization flow.
- Add activity/evidence timeline with actual before/after screenshots.

### Phase 5 — Workspace persistence and recovery

- Persist workspace files and browser profile intentionally.
- Document what survives Codespace stop/rebuild and what does not.
- Add safe restart and cleanup procedures.
- Do not claim durable storage unless tested against lifecycle events.

### Phase 6 — Hardening and compatibility

- Harden DNS/IP destination checks against IPv6, DNS rebinding, redirects, and alternate encodings.
- Add browser-context isolation and download restrictions.
- Add local fixture-site and multi-tenant integration tests.
- Document supported MCP hosts and transport modes.
- Perform dependency and container security reviews.

## Visual observation and evidence requirements

- Human live view must be authenticated and bound to one user, workspace, and short-lived session.
- Agent visual input uses on-demand screenshots and event-triggered sampling by default; continuous vision is explicit and rate-limited.
- Before/after evidence must include timestamp, workspace ID, action summary, and outcome.
- Never claim success solely because a tool call returned successfully; inspect the resulting state when visual verification matters.
- Screenshots are sensitive user data: do not log image contents and define retention/deletion before public beta.

## Platform constraints

GitHub Codespaces is not a permanent VM. It has monthly compute/storage quotas and automatically stops idle environments. Treat it as a user-owned development and short-session host, not as an always-on production server.

## Design decisions

- Playwright DOM operations before raw desktop coordinates where possible.
- One isolated desktop/browser session per user/workspace; no global process-level session sharing in a multi-tenant service.
- stdio MCP first for the prototype. Remote MCP requires its own authenticated transport.
- No unrestricted shell tool in the public control plane.
