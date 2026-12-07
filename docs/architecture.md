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
- The VNC server binds to loopback and requires a password; the forwarded 6080 port is configured as private.
- The browser can run headed on the virtual display with `CLOUDHAND_HEADLESS=false`.
- This is a development preview, not a production desktop gateway. Authentication, per-user isolation, and remote viewer lifecycle management remain unimplemented.

### Phase 2 — Desktop control (initial tools implemented)

- Implemented tools for pointer movement, left/middle/right click, bounded scrolling, text input, key presses, screen dimensions, and full desktop screenshots.
- Uses fixed executable names and argument arrays; there is no shell interpolation or unrestricted shell-execution MCP tool.
- Still required: explicit confirmation hooks for destructive or externally consequential actions, rate limits, and a global stop mechanism.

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

## Important platform constraint

GitHub Codespaces is not a permanent VM. It has included monthly compute and storage quotas and automatically stops idle environments. The project therefore treats Codespaces as a free development and short-session host, not as an always-on production server.

## Design decisions

- **Playwright before raw desktop coordinates:** DOM locators are more reliable and testable for web tasks. Desktop coordinates are added only for applications that cannot be controlled through browser semantics.
- **One browser session per MCP process:** avoids accidental cross-user session sharing in the prototype. Multi-user hosting is out of scope until authentication and isolation are designed.
- **stdio first:** simplest local MCP transport inside a Codespace. Remote MCP requires a separate authenticated transport and must not be exposed unauthenticated.
- **No unrestricted shell tool:** command execution would grant far more authority than the requested mouse/browser feature and expands the attack surface significantly.
