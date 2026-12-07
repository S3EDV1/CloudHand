# MouseClick

**Your AI's cloud computer.**

MouseClick is an experimental, self-hostable computer environment exposed to AI assistants through the Model Context Protocol (MCP). The long-term goal is a separate Linux cloud desktop with a real browser, screen visibility, mouse, keyboard, and persistent workspace. It does **not** control your personal computer.

> **Status: early prototype.** Browser automation, virtual-desktop controls, GitHub App authentication, account-scoped Codespaces APIs, a portable Node.js control plane, token refresh/revocation, account unlinking, persistent rate limits, and audit events are implemented in the open PR stack. The existing CI run on PR #13 passes, but the changes are not merged. The dashboard UI is implemented in the open PR stack, and PR #14 adds tenant-scoped activity history and session management; PR #15 adds individual-session revocation with tenant checks and audit logging. The portable Node host serves the dashboard and authenticated APIs from one origin; the separate Vercel preview is static and not connected to a live backend. Live GitHub App/OAuth testing, refresh-race testing, public-edge abuse protection, multi-user remote MCP authorization, and team workspace authorization remain incomplete. PR #16 adds an optional single-workspace authenticated HTTP preview.

## Non-negotiable constraints

- Free-tier-first: no paid APIs, subscriptions, or metered services are required by the source code.
- Cloud-hosted: the controlled environment is separate from the user's personal device.
- No always-on promise: GitHub Codespaces is a development environment with monthly quotas and automatic stopping, not a free permanent VPS.
- Explicit safety boundaries: private-network destinations are blocked by an initial URL policy; this prototype is not yet hardened for untrusted multi-user hosting.

## Current prototype

The MCP server currently provides:

| Tool | Purpose |
| --- | --- |
| `browser_open` | Open an HTTP or HTTPS URL in the isolated Playwright browser |
| `browser_click` | Click the first element matching a Playwright selector |
| `browser_type` | Fill a field matching a Playwright selector |
| `browser_press_key` | Press a key in the active page |
| `browser_get_state` | Read the current URL and page title |
| `browser_screenshot` | Return a screenshot of the browser viewport |
| `browser_close` | Close the browser session |
| `desktop_get_size` | Read virtual desktop dimensions |
| `desktop_move_mouse` | Move the desktop pointer to coordinates |
| `desktop_click` | Left, middle, or right click |
| `desktop_scroll` | Scroll up or down |
| `desktop_type_text` | Type text into the focused desktop application |
| `desktop_press_key` | Press a key or shortcut |
| `desktop_screenshot` | Capture the full virtual desktop as an image |
| `desktop_observe` | Capture the desktop and optionally analyze the image with Gemini vision |

The browser is launched headless by default. Set `CLOUDHAND_HEADLESS=false` only when a graphical display is available. The `CLOUDHAND_*` environment variable prefix is retained temporarily for compatibility with existing Codespaces.

## Run in GitHub Codespaces

1. Open this repository and choose **Code → Codespaces → Create codespace on main**.
2. In the terminal, install the browser:
   ```bash
   npm install
   npx playwright install chromium
   ```
3. Start the MCP server:
   ```bash
   npm run build
   npm start
   ```

The MCP server uses stdio. Connect it to an MCP host that can launch local stdio servers inside the same Codespace. A Codespace does not automatically make its MCP server available to ChatGPT.

### Optional visible desktop preview

The Dev Container includes an experimental XFCE + Xvfb + x11vnc + noVNC setup. It is not enabled automatically.

1. Start the virtual desktop in a terminal:
   ```bash
   export CLOUDHAND_VNC_PASSWORD='use-a-long-random-password'
   mouseclick-start-desktop
   ```
2. Open the forwarded **6080** port in the Codespaces Ports tab. Keep its visibility **Private** and enter the VNC password.
3. In a second terminal, start MouseClick with a visible browser:
   ```bash
   DISPLAY=:1 CLOUDHAND_HEADLESS=false npm start
   ```

This preview lets you see the same Chromium display used by the browser tools. The desktop MCP tools can also move and click the pointer, scroll, type, press keys, and capture the full desktop. They require the virtual display to be running and the MCP process to use `DISPLAY=:1`.

### Optional AI vision analysis

The `desktop_observe` MCP tool always returns the actual captured PNG. By default it does **not** upload the screenshot to any external service.

To explicitly enable cloud analysis with the Gemini Developer API, configure a Gemini API key from a project that has no billing enabled, then set:

```bash
export GEMINI_API_KEY='your-key'
export MOUSECLICK_ENABLE_CLOUD_VISION=true
```

The integration is pinned to `gemini-3.1-flash-lite`, currently listed with free image-input pricing, but Google's free-tier access and quotas can change or be unavailable to a given project. There is no paid-model fallback or automatic retry. If the key belongs to a billing-enabled project, Google may apply that project's billing rules. Do not use a paid project if you require a hard no-spend boundary. Screenshots are sent to Google only after the explicit opt-in variable is enabled. Google's free-tier terms state that submitted content may be used to improve its products, so never send passwords, access tokens, private documents, or other sensitive screen content. See the [Gemini API pricing and free-tier table](https://ai.google.dev/gemini-api/docs/pricing). This environment-variable key is suitable only for a self-hosted single-user prototype; a hosted multi-user service must not share the operator's key across tenants and needs a separate per-user authorization/BYOK design.

The live human viewer remains the experimental noVNC preview through the private Codespaces port. It is not yet a production dashboard viewer.

## Authenticated remote MCP (single-workspace preview)

The optional HTTP endpoint uses the existing official `@modelcontextprotocol/server` package. It does not add `@modelcontextprotocol/node` or any other dependency.

The endpoint is a **single-workspace preview**, not a multi-user production service. Each Codespace runs its own process and private forwarded port. Do not share the endpoint or its bearer token with another user. Team roles, per-workspace control-plane authorization, and remote desktop viewer authorization are still separate work.

1. In the Codespace, copy the exact HTTPS URL shown for port `8788` in the Ports tab.
2. Generate a random token and a fixed seven-day expiry:

```bash
export MOUSECLICK_MCP_TOKEN="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
export MOUSECLICK_MCP_TOKEN_EXPIRES_AT="$(node -e "process.stdout.write(String(Math.floor(Date.now()/1000)+7*86400))")"
export MOUSECLICK_MCP_PUBLIC_ORIGIN="https://YOUR-CODESPACE-PORT-URL"
export HOST="0.0.0.0"
export PORT="8788"
npm run build
npm run start:http
```

3. Configure your MCP client to use `https://YOUR-CODESPACE-PORT-URL/mcp` with the HTTP Bearer token from `MOUSECLICK_MCP_TOKEN`.
4. If the client sends an `Origin` header, set `MOUSECLICK_MCP_ALLOWED_ORIGINS` to its exact origin before starting the server. Requests without an Origin header are allowed.
5. The Origin allowlist is a request-origin check, not CORS support. Browser-based cross-origin MCP clients are not supported yet; use a native MCP client or a same-origin proxy.

Security boundaries:
- The forwarded Codespaces port is configured as **private**.
- The server requires a bearer token with a fixed expiry, validates the exact Host header, checks any supplied Origin against an explicit allowlist, limits request bodies to 1 MiB, and rate-limits requests to 120 per minute per workspace process.
- The bearer token is held only in the process environment. Do not commit it, paste it into issue comments, or put it in screenshots/logs. Generate a new token and restart the server when it expires.
- The HTTP transport is stateless; the browser and desktop controls still operate on the one Codespace process. It does not provide separate desktop/browser instances for multiple users or multiple AI clients.
- This preview does not yet include team roles, per-workspace token issuance/revocation from the dashboard, live GitHub OAuth verification, or an authenticated human desktop viewer.

## Development

Requirements: Node.js 22 or newer.

```bash
npm install
npx playwright install chromium
npm run typecheck
npm test
npm run build
```

## Architecture direction

See [docs/architecture.md](docs/architecture.md) for the staged design, trade-offs, and security boundaries.

## Free usage reality

GitHub Free personal accounts currently include 120 compute hours and 15 GB-month of Codespaces storage per month. Compute usage is multiplied by the selected machine's core multiplier; a 2-core Codespace consumes the quota at twice wall-clock time. Once included quota is exhausted, usage is blocked if no payment method is configured. See the [official Codespaces billing documentation](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces).

MouseClick will not enable paid billing or ask users to add a payment method. Codespaces should be stopped when not in use. This makes it suitable for development and short sessions, not a permanently running cloud computer.

## Security

Read [SECURITY.md](SECURITY.md) before exposing any service publicly. Never put passwords, tokens, cookies, or private data in Git. The current URL policy is a basic guard, not a complete defense against DNS rebinding, browser exploits, malicious pages, or prompt injection.

## License

No license has been selected yet. Until one is added, the repository is public but reuse is not automatically granted.


## GitHub authentication and Codespaces integration (open PR stack)

The implementation under `worker/` provides a portable Node.js control plane and an optional Cloudflare Worker adapter:

- GitHub App user authorization with PKCE S256, single-use OAuth transactions, and browser-binding cookies.
- GitHub-only MouseClick sign-in and multiple linked GitHub identities per MouseClick user.
- D1/SQLite-backed users, GitHub accounts, OAuth transactions, sessions, rate-limit buckets, and audit events.
- AES-256-GCM encryption for GitHub access/refresh tokens and temporary PKCE verifiers.
- HttpOnly, Secure, SameSite=Lax session cookies; token values are never returned to the browser.
- Expiring GitHub App user-token refresh and grant revocation on account unlink.
- Account-scoped repository listing and Codespaces list/create/start/stop/delete API routes. Create verifies repository access with the selected account; deletion requires explicit confirmation.
- Persistent per-account request limits and audit records for successful Codespaces mutations and account unlinking.
- Streaming 8 KB request-body enforcement for Codespaces creation.

See [worker/README.md](worker/README.md), [the D1 migrations](worker/migrations/), [the backend security status](docs/backend-security-status.md), and [the implementation notes](docs/github-auth-codespaces.md).

The PR stack is not merged or deployed. It requires a configured GitHub App, persistent database, secrets, HTTPS, and the exact callback URL. CI covers local tests and the desktop/noVNC container smoke test; it does not replace live GitHub OAuth, refresh-token rotation, grant revocation, multi-account tenant-isolation, refresh-race, or real Codespaces billing/lifecycle tests. Public deployment still needs an explicit audit-retention policy and reverse-proxy rate-limit configuration. The dashboard and a single-workspace authenticated remote MCP preview are implemented in the open PR stack; live GitHub OAuth, multi-user remote MCP authorization, team roles/workspace authorization, and a production desktop viewer remain incomplete.
