# MouseClick product roadmap

> Product direction: a cloud-hosted Linux computer that an AI assistant can operate through MCP, with a human-visible desktop and browser. The user's personal device is not controlled.

## Product decisions

- Product and repository name: MouseClick. The GitHub repository rename has been completed and verified.
- Authentication provider: GitHub only. No Google sign-in, email/password login, or additional identity provider.
- GitHub is also the source of repository and Codespaces authorization. Authentication and resource permissions must remain separate concepts in the implementation.
- Multiple GitHub accounts may be linked explicitly by the same MouseClick user. Each account connection must be independently identifiable, revocable, and scoped.
- Each Codespace must be created under the selected user's GitHub account and repository. MouseClick must not silently pay for compute or storage on behalf of users.
- The service must not bypass GitHub quotas, billing, account restrictions, or terms by rotating accounts.
- The free tier is the product baseline. Never promise unlimited, permanent, or always-on compute.
- The product is multi-tenant by design. A public release is blocked until tenant isolation and authorization are verified.
- The system may only control the cloud workspace created for the signed-in user. It must never silently control the user's personal computer.

## Current implementation boundary

The current default branch is an early, single-process MCP prototype. It has Playwright browser actions and basic virtual-desktop controls over stdio. It does not yet provide a production web dashboard, GitHub authentication, remote MCP authentication, Codespaces lifecycle management, durable per-user workspaces, or production-grade multi-tenant isolation.

A passing prototype CI run is not evidence that the public multi-user product is ready.

## Target architecture

- **Web dashboard:** account sign-in, linked GitHub accounts, repository selection, Codespaces lifecycle, workspace status, MCP connection details, usage guidance, and security controls.
- **Cloudflare edge/API:** public web delivery and lightweight control-plane APIs, subject to current free-plan limits. Do not run a persistent Linux desktop inside Workers.
- **GitHub App:** GitHub-only sign-in and narrowly scoped user authorization. Use explicit account-linking flows for additional GitHub accounts. Request only the permissions required for each operation.
- **GitHub Codespaces:** user-owned Linux execution environment. Treat quotas, idle stopping, storage, machine types, and availability as GitHub-controlled constraints.
- **Workspace agent:** per-Codespace MCP server and desktop/browser adapters. The control plane must authenticate and authorize every connection to a specific tenant and workspace.
- **Human desktop viewer:** private, authenticated, short-lived access to the matching workspace. Viewer credentials must not be shared across users or exposed in logs.
- **Persistence:** store only the control-plane metadata needed to recover user workspaces. Document exactly what survives stop, rebuild, deletion, and quota exhaustion.

## Required visual capabilities

The product must support **both live desktop viewing and screenshot-based AI vision/evidence**. This is a core capability, not an optional cosmetic feature.

- A user can open a live view of their own cloud workspace from the dashboard, with authenticated workspace-scoped access and explicit disconnect/pause controls.
- The agent can capture the current desktop on demand, inspect the image using a vision-capable model, and repeat capture after meaningful actions to verify the visible result.
- A task/activity history can show before-and-after screenshots with timestamps, the action performed, and a truthful result status.
- The agent can return screenshot/image content to MCP clients that support image content. The UI should also make the evidence available even when an MCP host cannot display images.
- Live viewing for the human and AI visual analysis are separate data paths. Do not stream every frame to the model by default. Prefer on-demand and event-triggered frames; any continuous AI vision mode must be opt-in and rate-limited.
- The dashboard must visibly indicate when viewing/capture is active and offer a stop control.
- Screenshots and streams must be isolated by user/workspace, protected from unauthorized access, and covered by retention/deletion rules before public beta.

### Visual capability acceptance criteria

1. A user can open, pause, resume, and disconnect the live viewer for exactly one authorized workspace.
2. A screenshot tool returns a valid image and metadata for the selected workspace.
3. The agent can receive the screenshot as image input when a vision provider is configured; unsupported/no-provider states are reported clearly, never simulated.
4. A test task records a before image, performs a visible action, captures an after image, and presents both images in the activity history.
5. Negative tests prove a user cannot view or retrieve another user's stream or screenshots.
6. Viewer disconnect/revocation takes effect promptly; expired sessions cannot reconnect.
7. No image or video content is written to application logs.

## Delivery stages

### Stage 0 — Repository baseline and product contract

- Record the current prototype boundary and the non-negotiable product decisions.
- Keep work on feature branches and use pull requests for review.
- Establish a clear roadmap, security gates, and dashboard requirements.
- Repository rename completed: `S3EDV1/MouseClick`. Keep documentation, package metadata, MCP metadata, and developer-container labels aligned with MouseClick.

### Stage 1 — Prototype hardening

Implemented in the visual-observation prototype branch:
- Add `desktop_observe`, which returns a real PNG plus capture timestamp and desktop dimensions.
- Add opt-in Gemini screenshot analysis using `gemini-3.1-flash-lite`; external image upload is disabled by default and requires an explicit environment flag.
- Add unit tests for cloud-vision opt-in, inline image request construction, provider errors, image-size limits, and screenshot metadata.
- Replace the unauthenticated Xvfb `-ac` mode with a per-session Xauthority cookie.
- Add a container smoke test that starts Xvfb/x11vnc/noVNC and checks the viewer page is served.

Still not implemented or verified:
- Actual interactive noVNC browser session in a live Codespace.
- Dashboard-based viewer, screenshot evidence history, and automatic before/after action orchestration.
- Production-grade per-user viewer authorization and multi-tenant isolation.
- DNS-resolution-aware SSRF protection and container egress enforcement.

### Remaining hardening tasks

- Review URL validation, redirects, DNS resolution, IPv4/IPv6 edge cases, browser downloads, and browser context lifecycle.
- Add focused unit tests and local-fixture integration tests for browser and desktop operations.
- Ensure browser contexts and desktop sessions have explicit lifecycle cleanup.
- Add dependency, secret, and static-analysis checks where they can run within the repository's free CI allowance.
- Keep dangerous or externally consequential actions behind explicit policy/confirmation boundaries before any public deployment.

### Stage 2 — Authentication and tenant model

- Implement GitHub-only sign-in with state validation, PKCE where supported by the selected GitHub App flow, secure callback handling, and session rotation.
- Model MouseClick users, linked GitHub identities, repositories, Codespaces, and workspace sessions separately.
- Encrypt tokens at rest; never expose GitHub tokens to browser JavaScript, MCP tool output, or logs.
- Support explicit link/unlink of additional GitHub accounts and handle revoked/expired tokens.
- Enforce tenant ownership on every API, database query, MCP session, and viewer connection.
- Add negative tests proving one user cannot read, operate, or attach to another user's resources.

### Stage 3 — Codespaces lifecycle and remote MCP

- List eligible repositories and Codespaces for the selected linked account.
- Create, inspect, start, stop, and delete only after ownership and permission checks.
- Use the user's own GitHub authorization and quota. Explain when a user must upgrade their own GitHub plan; do not charge the MouseClick owner.
- Establish authenticated remote MCP transport with per-user/per-workspace authorization and revocation.
- Verify reconnection, stopped Codespace behavior, expiry, and cleanup.

### Stage 4 — Dashboard and UX

Build the dashboard after the underlying account, workspace, and authorization contracts are stable enough to render real states. The dashboard is a core product surface, not a decorative landing page.

Required areas:
- **Overview:** workspace status, selected GitHub account, selected repository, and clear next action.
- **GitHub accounts:** connect another account, select active account, show permissions/status, and revoke a connection.
- **Repositories:** searchable repository picker scoped to the selected account, with permission and eligibility states.
- **Linux workspaces:** create/open/start/stop/delete flows with clear confirmation for destructive actions; show machine, lifecycle, and quota caveats.
- **Desktop:** launch a secure viewer for the selected workspace and show connection/loading/error states.
- **MCP connection:** show endpoint and client setup instructions only after a secure session exists; provide copy actions and token rotation/revocation.
- **Projects and files:** show workspace projects and recovery status without implying persistence that has not been tested.
- **Settings and security:** active sessions, linked identities, revoke controls, privacy information, and account deletion/export policy when implemented.

UX quality gates:
- Responsive mobile-first layout and usable desktop layout.
- Clear visual hierarchy, restrained color system, consistent spacing, and readable typography.
- Accessible labels, keyboard navigation, focus states, contrast, and screen-reader semantics.
- Real loading, empty, success, partial-permission, quota-exhausted, stopped, expired, and error states.
- Destructive actions require clear confirmation; never use fake or inert buttons.
- Avoid fake usage meters, fabricated quota values, placeholder integrations, and claims that features work when they do not.
- Review the interface against the actual user journeys before calling the dashboard complete.
- Use available design/review skills and tools only when actually exposed in the session. Do not claim an unavailable tool or skill was used.

### Stage 5 — Public beta gates

A public multi-user beta is blocked until:
- Cross-tenant access tests pass.
- OAuth/session/token handling has been reviewed.
- Browser network isolation has been tested beyond hostname string checks.
- Desktop viewer access is authenticated, scoped, and revocable.
- Rate limits, resource limits, abuse controls, audit events, and emergency stop behavior exist.
- Privacy, security, acceptable-use, and data-retention documentation matches actual behavior.
- CI passes on the exact release commit and a human reviews the release candidate.

## Testing and release rules

- Work in small, reviewable pull requests. Never push feature work directly to `main`.
- Run typecheck, unit tests, build, and relevant integration/security tests for each change.
- Add regression tests for every fixed bug.
- Report what was tested, what was skipped, and what remains unverified.
- Do not merge a pull request or change repository visibility/settings without explicit approval.
- Do not add paid services, subscriptions, or metered infrastructure as a project dependency without approval.
- Keep credentials, tokens, cookies, and user data out of Git and CI logs.

## Non-goals and claims to avoid

- No promise of a free, unlimited, 24/7 Linux VPS.
- No claim that Cloudflare Workers can host a persistent graphical Linux desktop.
- No bypass of GitHub usage limits by account rotation.
- No public multi-user launch while the current single-session prototype remains unisolated.
- No claim of ChatGPT Free compatibility unless the relevant client officially supports the required remote MCP connection flow.

## Current progress: GitHub auth and Codespaces integration foundation

A feature branch is implementing the first backend building blocks for the next delivery stage: GitHub App OAuth with PKCE/state helpers and a Codespaces client that acts only with the explicitly selected account's user access token. This does not complete browser login, account linking, token persistence/encryption, Worker routes, D1, repository selection, or the dashboard. The branch must pass CI and review before it is considered integrated. See [docs/github-auth-codespaces.md](github-auth-codespaces.md).
