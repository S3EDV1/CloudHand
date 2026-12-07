# MouseClick

**Your AI's cloud computer.**

MouseClick is an experimental, self-hostable computer environment exposed to AI assistants through MCP. The long-term goal is a separate Linux cloud desktop with a real browser, screen visibility, mouse, keyboard, and persistent workspace. It does **not** control your personal computer.

> **Status: early prototype.** Browser automation, virtual desktop controls, screenshot observation, GitHub App OAuth control-plane routes, D1 session/account storage, and account-scoped Codespaces API routes are now present on the open feature PR. They are not deployed or production-ready. Durable workspace persistence, full cross-tenant integration tests, rate limiting, audit events, remote MCP, and the production dashboard remain incomplete.

## Non-negotiable constraints

- Free-tier-first: no paid APIs, subscriptions, or metered services are required by the source code.
- Cloud-hosted: the controlled environment is separate from the user's personal device.
- No always-on promise: GitHub Codespaces has monthly quotas and automatic stopping; it is not a free permanent VPS.
- Explicit safety boundaries: initial URL restrictions are not a complete defense against DNS rebinding, browser exploits, malicious pages, or prompt injection.
- No quota evasion: each user operates their own linked GitHub account and remains subject to GitHub's limits and terms.

## Current MCP prototype

The MCP server currently provides browser navigation and interaction, desktop mouse/keyboard controls, screenshots, and optional Gemini image analysis through the `desktop_observe` tool. It still runs over stdio; authenticated remote MCP is not implemented.

## GitHub control plane (feature branch)

The open PR adds a separate Cloudflare Worker entry point under `worker/`:

- GitHub App user authorization with PKCE S256, one-time OAuth transactions, and browser-binding cookies.
- GitHub-only MouseClick sign-in and linking of multiple GitHub identities to one MouseClick user.
- D1-backed users, GitHub accounts, OAuth transactions, and sessions.
- AES-256-GCM encryption for GitHub access/refresh tokens and temporary PKCE verifiers.
- HttpOnly, Secure, SameSite=Lax session cookies; token values are never returned to the browser.
- Account-scoped repository listing and Codespaces list/create/start/stop/delete API routes. Create verifies repository access with the selected account; deletion requires explicit confirmation.

See [worker/README.md](worker/README.md), [the D1 migration](worker/migrations/0001_auth.sql), and [the architecture notes](docs/github-auth-codespaces.md).

This branch has not been deployed. Configure the GitHub App, D1 database, Worker secrets, and callback URL before attempting a real sign-in. Token refresh, unlinking, rate limiting, audit events, stronger cross-tenant tests, and the dashboard are still required before public use.

## Run the local MCP prototype

Requirements: Node.js 22 or newer.

```bash
npm install
npx playwright install chromium
npm run typecheck
npm test
npm run build
```

The MCP server uses stdio. Connect it to an MCP host that can launch local stdio servers inside the same Codespace. A Codespace does not automatically make its MCP server available to ChatGPT.

## Optional desktop preview and vision

The Dev Container includes an experimental XFCE + Xvfb + x11vnc + noVNC setup. Keep the forwarded 6080 port private. The `desktop_observe` tool returns a real PNG; cloud analysis is disabled unless explicitly enabled with `MOUSECLICK_ENABLE_CLOUD_VISION=true` and a Gemini API key. Never send passwords, access tokens, or private documents to a third-party vision provider.

## Free usage reality

GitHub Codespaces has included monthly compute and storage quotas; machine size affects how quickly compute quota is consumed. Codespaces stop after inactivity and are not suitable as a permanently running desktop. See the [official Codespaces billing documentation](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces).

MouseClick will not enable paid billing or ask users to add a payment method. Users must stay within their own available quota.

## Security

Read [SECURITY.md](SECURITY.md) before exposing any service publicly. Never put passwords, tokens, cookies, or private data in Git. The Worker must not be considered production-ready until the listed hardening and integration work is complete.

## License

No license has been selected yet. Until one is added, the repository is public but reuse is not automatically granted.
