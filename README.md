# MouseClick

**Your AI's cloud computer.**

MouseClick is a self-hostable cloud computer that AI assistants can control through the Model Context Protocol (MCP). It is designed to run in a separate Linux workspace with a real browser, screen visibility, mouse, keyboard, and persistent workspace. It does **not** control your personal computer.

> **Status: experimental, not production-ready.** The existing prototype includes browser automation, virtual-desktop controls, GitHub App authentication, account-scoped Codespaces APIs, a portable Node.js control plane, and a multilingual dashboard in the open PR stack. PR #17 is the replacement architecture track: it migrates the MCP server layer to Prefect's official FastMCP TypeScript framework and is intentionally a draft. Per-user runtime isolation primitives are now implemented in the redesign branch. Each signed-in user must have private workspaces and Codespaces owned by their linked GitHub account. Shared projects, teams, memberships, and cross-user workspace access are out of scope. Production Codespace/display provisioning, authenticated live viewer, evidence history, remote MCP Worker deployment, live OAuth/Codespaces validation, runtime shutdown bridge, session timer, and production security review are still incomplete.

## Non-negotiable constraints

- Free-tier-first: no paid APIs, subscriptions, or metered services are required by the source code.
- Cloud-hosted: the controlled environment is separate from the user's personal device.
- No always-on promise: GitHub Codespaces is a development environment with monthly quotas and automatic stopping, not a free permanent VPS.
- Each user's GitHub account owns and pays for their own Codespaces usage, subject to GitHub's quotas and billing rules.
- Multi-tenant access is denied by default. Authentication and authorization are separate checks.
- No public multi-user deployment until tenant isolation, browser network restrictions, viewer authentication, and cross-user tests are complete.
- Every authenticated runtime is scoped to the signed-in user and workspace. Users cannot share or resolve another user's runtime.

## Requirements

- Node.js **24.15.0 or newer**. The self-hosted control plane uses Node's built-in `node:sqlite` and enforces this minimum at startup.
- Linux with a virtual display and desktop utilities (`Xvfb`, `xdotool`, and `scrot`) for mouse, keyboard, and screenshot control.
- WebMCP is optional and experimental. Unsupported browsers continue through Playwright and desktop controls.

## MCP implementation

The redesign uses `@prefecthq/fastmcp-ts`, Prefect's official TypeScript counterpart to its Python FastMCP framework. The current migration keeps the existing TypeScript/Node browser and desktop adapters; it does not port the project to Python just to use the Python package.

The MCP server currently runs over stdio by default. An optional authenticated Streamable HTTP preview is also available for one private Codespace workspace; it is not a multi-user service and must not be shared across users.

### Optional authenticated FastMCP HTTP preview

1. Generate a 256-bit bearer token and a seven-day expiry in the Codespace terminal:
   ```bash
   export MOUSECLICK_MCP_TOKEN="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
   export MOUSECLICK_MCP_TOKEN_EXPIRES_AT="$(node -e "process.stdout.write(String(Math.floor(Date.now()/1000)+7*86400))")"
   ```
2. Copy the exact HTTPS origin shown for forwarded port **8788** in the Codespaces Ports tab, without a trailing path:
   ```bash
   export MOUSECLICK_MCP_PUBLIC_ORIGIN="https://YOUR-CODESPACE-8788-URL"
   export HOST="0.0.0.0"
   export PORT="8788"
   ```
3. If the MCP client sends an `Origin` header, set its exact origin:
   ```bash
   export MOUSECLICK_MCP_ALLOWED_ORIGINS="https://YOUR-MCP-CLIENT-ORIGIN"
   ```
4. Build and start the HTTP server:
   ```bash
   npm run build
   npm run start:http
   ```
5. Configure the MCP client with `https://YOUR-CODESPACE-8788-URL/mcp` and the bearer token. Keep the Codespaces port visibility set to **Private**.

The preview validates the bearer token and expiry, exact Host, optional exact Origin, a 1 MiB request-body cap, and a 120-request-per-minute per-process limit. The token is manually configured in the Codespace environment; the dashboard does not yet issue, list, rotate, or revoke MCP tokens. The token is a private preview credential, not a production per-user credential issuer. Do not put the token in Git, screenshots, issue comments, or logs. Restart with a new token when it expires.

The MCP server currently runs over stdio:

```bash
npm install
npx playwright install chromium
npm run build
npm start
```

Connect it to an MCP host that can launch local stdio servers inside the same Codespace. A Codespace does not automatically make its MCP server available to ChatGPT. Remote Streamable HTTP is available only as a private single-workspace preview. It is not ready for public or multi-user hosting.

### OAuth-protected remote MCP Worker

A separate Worker entrypoint now exists at `worker/src/mcp-worker.ts`. It uses Cloudflare Agents `createMcpHandler`, MCP SDK v2, and Workers OAuth Provider. It exposes `mouseclick_github_accounts`, `codespaces_list`, and `codespace_start` using the authenticated MouseClick user identity and account ownership checks. `codespace_stop` intentionally returns `SAFE_SHUTDOWN_NOT_READY` and sends no stop request until the runtime can drain operations and confirm saves.

See [remote MCP OAuth setup](docs/remote-mcp-oauth.md) and [the separate Worker example config](worker/wrangler.mcp.example.toml). This source is not deployed. It needs a KV namespace, the existing D1 database binding, its own Worker secrets, a configured public URL, and a live OAuth/client integration test. The session timer is still not an operational MCP tool.

## WebMCP compatibility

Dashboard WebMCP tools are intended for browser-integrated or in-page agents in the same browser context; they are not automatically exposed to remote MCP clients. FastMCP remains the server-side interface for remote AI clients.

MouseClick uses native `document.modelContext` when the active browser page exposes it. The dashboard registers a small set of read-only tools only after a live GitHub-backed sign-in; preview/demo data is never exposed. The workspace MCP server can discover tools announced by the active website through `browser_discover_webmcp_tools`, but discovery does not execute them.

WebMCP is an experimental Community Group draft, not a W3C Standard, and browser support is not universal. When the API is unavailable, the existing Playwright and desktop controls remain available. Website-provided tool names, descriptions, schemas, annotations, and results are untrusted. Every external website tool execution will require a trusted one-time MouseClick confirmation; site-provided annotations never bypass approval. Execution remains disabled until that confirmation flow exists; website tools cannot access MouseClick account or workspace management APIs.

## Current browser and desktop tools

| Tool | Purpose |
| --- | --- |
| `browser_open` | Open an HTTP or HTTPS URL in the isolated Playwright browser |
| `browser_click` | Click the first element matching a Playwright selector |
| `browser_type` | Fill a field matching a Playwright selector |
| `browser_press_key` | Press a key in the active page |
| `browser_get_state` | Read the current URL and page title |
| `browser_discover_webmcp_tools` | Discover untrusted tools exposed by the active page; does not execute them |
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

1. Open the repository and choose **Code → Codespaces → Create codespace on main**.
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

## Optional AI vision analysis

The `desktop_observe` MCP tool always returns the actual captured PNG. By default it does **not** upload the screenshot to any external service.

To explicitly enable cloud analysis with the Gemini Developer API, configure a Gemini API key from a project that has no billing enabled, then set:

```bash
export GEMINI_API_KEY='your-key'
export MOUSECLICK_ENABLE_CLOUD_VISION=true
```

The integration is pinned to `gemini-3.1-flash-lite`, currently listed with free image-input pricing, but Google's free-tier access and quotas can change or be unavailable to a given project. There is no paid-model fallback or automatic retry. If the key belongs to a billing-enabled project, Google may apply that project's billing rules. Do not use a paid project if you require a hard no-spend boundary. Screenshots are sent to Google only after the explicit opt-in variable is enabled. Google's free-tier terms state that submitted content may be used to improve its products, so never send passwords, access tokens, private documents, or other sensitive screen content. See the [Gemini API pricing and free-tier table](https://ai.google.dev/gemini-api/docs/pricing).

The live human viewer remains the experimental noVNC preview through the private Codespaces port. It is not yet a production dashboard viewer.

## Development and tests

- MCP runtime: Node.js 22 or newer.
- Self-hosted SQLite control plane: Node.js 24.15.0 or newer.
- The Dev Container uses Node.js 24 to satisfy both runtimes.

```bash
npm install
npx playwright install chromium
npm run typecheck
npm test
npm run build
npm run build:control-plane
npm run test:control-plane
```

The root test command recursively discovers TypeScript tests under `src/` and `worker/src/`; the control-plane HTTP integration tests run separately.

## Control plane and dashboard

The implementation under `worker/` provides a portable Node.js control plane and an optional Cloudflare Worker adapter. It includes GitHub App OAuth with PKCE, linked GitHub accounts, encrypted tokens, account-scoped repository/Codespaces APIs, session management, and activity history. The portable Node host serves the dashboard and same-origin APIs. Cloudflare Workers remain an optional control-plane adapter; they do not host a persistent Linux desktop, X11 server, or Chromium process.

See [worker/README.md](worker/README.md), [docs/architecture.md](docs/architecture.md), [docs/backend-security-status.md](docs/backend-security-status.md), and [docs/mouseclick-roadmap.md](docs/mouseclick-roadmap.md).

The Vercel preview is static and is not connected to a live backend. Do not present it as a working production service.

## Codespaces pause and resume

The dashboard offers Start and Stop actions for each listed Codespace. Use **Stop** when pausing work; closing a browser tab does not stop a Codespace. Starting it later resumes the same saved workspace. Stop ends compute usage, but storage continues to count while the Codespace exists. Do not choose Delete when you intend to resume later.

New Codespaces keep GitHub’s **30-minute default idle timeout** until we verify that MouseClick’s remote desktop and MCP-driven automation reliably count as Codespaces activity. Users can choose 5, 10, 15, 60, or 120 minutes when creating a workspace. GitHub also enforces a 12-hour maximum lifetime for a running Codespace, after which it stops and can be restarted.

Current included quota for personal accounts on GitHub Free is **120 core-hours and 15 GB-month of storage per month**. Core-hours scale with machine size: a 2-core machine uses 2 core-hours per running hour; a 4-core machine uses 4. Organization and enterprise plans do not include this personal free quota. These limits can change; check GitHub's [billing documentation](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces).

The remote MCP source exposes Codespaces list and start tools through OAuth. A stop tool is present but deliberately safe-disabled until the runtime can drain AI operations and confirm filesystem saves. The unattended session timer is not exposed yet. See [remote MCP OAuth setup](docs/remote-mcp-oauth.md) and [the session timer and graceful-stop design](docs/session-timer-and-graceful-stop.md). Deployment, the runtime bridge, timer controller, and end-to-end tests remain incomplete.

## Free usage reality

GitHub Free personal accounts have Codespaces compute and storage quotas. Compute usage depends on the selected machine's core multiplier; larger machines consume quota faster. Once included quota is exhausted, usage may be blocked if no payment method is configured. Check the [official Codespaces billing documentation](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces) for current limits.

MouseClick will not enable paid billing or ask users to add a payment method. Codespaces should be stopped when not in use. This makes the free setup suitable for development and short sessions, not a permanently running cloud computer.

## Security

Read [SECURITY.md](SECURITY.md) before exposing any service publicly. Never put passwords, tokens, cookies, or private data in Git. The current URL policy is defense in depth, not a complete defense against DNS rebinding, private DNS answers, browser vulnerabilities, malicious pages, or prompt injection. The prototype is not ready for public hosting until per-user isolation, browser network restrictions, and viewer authentication are verified.

## License

No license has been selected yet. Until one is added, the repository is public but reuse is not automatically granted.
