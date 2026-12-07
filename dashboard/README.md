# MouseClick dashboard

A dependency-free static dashboard for the MouseClick control plane.

## Local preview

From the repository root:

```bash
cd dashboard
python -m http.server 4173
```

Open `http://localhost:4173`. If the backend API is not reachable at the same origin, the page automatically uses clearly labelled sample data. Preview actions are simulated and do not create or change GitHub resources.

## Vercel preview

Configure the Vercel project with:

- Root Directory: `dashboard`
- Framework Preset: Other
- Build Command: disabled / empty
- Output Directory: default / empty
- Install Command: disabled / empty

The dashboard uses plain HTML, CSS, and browser JavaScript. It adds no npm dependencies and requires no build step.

The layout adapts across desktop, tablet, and phone widths. On tablet and phone, the sidebar becomes an accessible slide-in menu and workspace rows become compact cards instead of forcing a wide horizontally-scrolling table. Touch controls use larger hit areas, and the create dialog respects mobile safe areas.

## Backend integration

The dashboard calls the existing same-origin endpoints:

- `GET /api/me`
- `GET /api/activity` (latest 50 audit events for the signed-in user)
- `GET /api/sessions` (active sessions; token hashes are never returned)
- `POST /api/sessions/revoke-others` (revokes every other session; requires same-origin request)
- `GET /api/github/accounts/:accountId/repositories`
- `GET /api/github/accounts/:accountId/codespaces?page=1`
- `POST /api/github/accounts/:accountId/codespaces`
- `POST /api/github/accounts/:accountId/codespaces/:name/start`
- `POST /api/github/accounts/:accountId/codespaces/:name/stop`
- `DELETE /api/github/accounts/:accountId`
- `GET /auth/github/start` and `GET /auth/github/start?mode=link`

The portable Node host now serves the dashboard at `/` and routes `/api/*` and `/auth/*` through the same origin automatically. Set `APP_BASE_URL` to that public HTTPS origin so OAuth callbacks, redirects, cookies, and same-origin mutation checks remain aligned. Do not expose GitHub credentials in browser JavaScript or static environment files.

If the dashboard is hosted separately (for example, the static Vercel preview), route `/api/*` and `/auth/*` through a same-origin HTTPS reverse proxy to the portable Node control plane. The Vercel preview remains static and is not connected to a live backend; sample data is not live account data.

## WebMCP

When the browser provides the native `document.modelContext` API, the dashboard registers three read-only tools for the currently authenticated user: overview, linked GitHub accounts, and cloud workspaces. They are unregistered when the dashboard leaves live authenticated mode. Demo data is never exposed. The dashboard does not include a polyfill or a second MCP bridge; browsers without native WebMCP continue to use the normal dashboard UI.
