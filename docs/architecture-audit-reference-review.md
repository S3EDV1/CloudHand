# MouseClick architecture audit and reference review

Date: 2026-12-07

Status: initial repository/reference audit. This document records findings and proposed changes; it does not claim that the product is production-ready.

## Product direction confirmed

- MouseClick is self-hosted: each deployment is installed by its owner on a host they control.
- The first workspace provider is GitHub Codespaces.
- A Codespace must be prepared as a real Linux graphical desktop, including browser, windows, mouse, keyboard, screenshots, and visual verification.
- A user signs in with GitHub and can link multiple GitHub accounts, then explicitly choose which account owns an operation.
- The user who owns/creates a Codespace is responsible for its GitHub usage and billing. MouseClick must not pay for users or rotate accounts to bypass quotas.
- A deployment can support a team. Members have private accounts and personal workspaces; explicitly shared projects/workspaces have role-based access.
- Arabic, English, Chinese, Dutch, and Japanese are required in both the UI and AI-facing interaction. Additional languages should be addable.
- No bundled workspace templates are required for the first release. Installation, configuration, and copy/paste commands must be documented clearly.
- Do not merge changes to `main` without the user's explicit approval.

## Current repository baseline

Repository: https://github.com/S3EDV1/MouseClick

Default branch `main` at audit time: `92dfb9aeb8004cc2aaeba1c935fcc70d72d83c57`.

The current application is a TypeScript/Node.js MCP server (Node >=22) using the official `@modelcontextprotocol/server` SDK, Zod, and Playwright. It currently starts with `StdioServerTransport`. Browser and virtual desktop tools are registered in `src/index.ts`.

The devcontainer installs XFCE, Xvfb, x11vnc, noVNC, xdotool, and browser dependencies. This is a useful base for a graphical Codespace. The CI smoke test starts the protected desktop/noVNC services, but that is not equivalent to a manual test inside a real GitHub Codespace or a full authenticated viewer test.

The main branch does not yet contain GitHub login, account linking, Codespaces lifecycle APIs, a dashboard, team permissions, or authenticated remote MCP.

## Open PR #8 audit

PR: https://github.com/S3EDV1/MouseClick/pull/8

Head at audit time: `503b58c1b19f34c3e2943523189f650b30639616`.

PR #8 adds:
- GitHub App user authorization with PKCE and browser-bound one-time OAuth transactions.
- Multiple linked GitHub identities per MouseClick user.
- D1 tables for users, GitHub accounts, OAuth transactions, and sessions.
- AES-GCM encrypted GitHub tokens and hashed session tokens.
- Account-scoped repository and Codespaces list/create/start/stop/delete endpoints.

The current PR implementation places the control plane in a **Cloudflare Worker** and uses **Cloudflare D1** directly. That conflicts with the self-host-anywhere requirement if treated as the only implementation. Cloudflare must not be a required dependency.

The latest PR-head workflow run found during this audit was run `47824431193`, and its single validation job completed successfully. Its steps included MCP/Worker typechecks, D1 schema validation, unit and desktop tests, Worker primitive tests, MCP build, Docker build, and the protected noVNC startup smoke test.

That CI result does **not** prove:
- a real GitHub App OAuth login works in a deployed environment;
- a real Codespace can be created, started, stopped, or deleted;
- token refresh/revocation works;
- users/teams are isolated end-to-end;
- the graphical desktop can be securely viewed and controlled remotely;
- remote MCP authentication works.

The PR itself correctly lists token lifecycle, unlinking, rate limits, audit events, idempotency, full cross-tenant tests, dashboard, authenticated viewer, and remote MCP as unfinished.

### Recommended treatment of PR #8

Do not merge PR #8 unchanged as the final architecture.

Preserve and reuse its good security work (PKCE, browser binding, encrypted token storage, hashed sessions, account-scoped queries), but move the control-plane logic behind portable interfaces:
- HTTP application independent of Cloudflare-specific request/runtime APIs;
- storage interface independent of D1;
- a portable default database for self-hosting, with an optional managed database adapter later;
- GitHub API client independent of the hosting provider;
- deployment-specific adapters only where needed.

A Cloudflare deployment can be an optional adapter in the future, not the core requirement. The first supported self-hosting path should be Docker on a general-purpose host with persistent storage and outbound HTTPS.

## Reference repository review

### 1. PrefectHQ/fastmcp and PrefectHQ/fastmcp-ts

- Python framework: https://github.com/PrefectHQ/fastmcp
- TypeScript framework: https://github.com/PrefectHQ/fastmcp-ts
- The TypeScript package is `@prefecthq/fastmcp-ts`; the inspected package metadata reports version `1.17.0`, Node >=22, and Apache-2.0.
- FastMCP TypeScript builds on the official MCP TypeScript SDK and offers server/client support, HTTP transport, CLI inspection/calling, and interactive app/provider patterns.

MouseClick already uses the official MCP TypeScript SDK. FastMCP TS is therefore a candidate improvement, not an automatic replacement. Run a small compatibility spike comparing:
1. stdio support;
2. Streamable HTTP support and session isolation;
3. authentication hooks and per-user authorization;
4. image content returned from desktop screenshots;
5. tool schema validation and error handling;
6. dependency size and memory/startup overhead;
7. test coverage and compatibility with the existing tools.

Adopt FastMCP TS only if it simplifies the required remote MCP and UI flows without weakening security or increasing unnecessary runtime cost. Do not add the Python FastMCP runtime to the TypeScript service unless a separate Python component has a clear need.

### 2. HKUDS/CLI-Anything

Repository: https://github.com/HKUDS/CLI-Anything

The project builds structured, agent-friendly CLI harnesses around existing desktop software. Its useful patterns for MouseClick are:
- commands with clear names and predictable arguments;
- structured JSON output plus readable human output;
- a discoverable help surface;
- per-tool tests and end-to-end tests;
- preview/verification loops for generated artifacts.

Use these patterns for selected programs inside the Codespace. Do not bundle or install the entire CLI-Anything repository or all its generated integrations into MouseClick. Each generated or adopted harness must be reviewed for its own dependencies, license, command safety, and test coverage.

The repository's main license is Apache-2.0. Individual third-party programs wrapped by its harnesses retain their own licenses.

### 3. EL4CTEO/fast-anything

Repository: https://github.com/EL4CTEO/fast-anything

This is a development-time performance tool. It profiles an application, identifies expensive functions, and can port selected deterministic functions to Rust while replaying recorded calls to verify behavior. Its repository provides MIT and Apache-2.0 licensing options.

Use it only after MouseClick has repeatable benchmarks and a measured bottleneck. Do not rewrite the codebase in Rust and do not add fast-anything as a production dependency.

### 4. erkamyaman/rust-anything

Repository: https://github.com/erkamyaman/rust-anything

This is also a development-time behavior-preserving migration tool. It records real calls to the original implementation, replays them against a Rust port, and gates the port on equivalent behavior. The repository reports MIT licensing (the current Cargo metadata also declares MIT OR Apache-2.0).

Use it as an optional engineering tool when a specific deterministic function is proven to be slow. It is not a runtime component of MouseClick. Avoid duplicate optimization workflows: choose either fast-anything or rust-anything for a particular migration task, not both automatically.

### 5. Rudra644/Awesome-Rust-Cli-Tools

Repository: https://github.com/Rudra644/Awesome-Rust-Cli-Tools

This is a catalog, not a software framework. Its MIT license applies to the list itself; every listed tool has its own license and maintenance status.

Use it as a discovery list only. Evaluate individual tools when a concrete need appears (for example, file search, process inspection, or benchmarking). Do not install the whole list.

## Proposed target architecture

1. **Self-hosted control plane**
   - Portable Node.js HTTP application.
   - GitHub sign-in, account linking, team membership, project/workspace records, authorization, audit history, and MCP connection management.
   - No mandatory Cloudflare Worker or D1 dependency.

2. **Storage**
   - A defined storage interface so authentication and workspace code do not depend on one database.
   - Pick the first database based on deployment and team requirements; support persistent storage and backups.
   - Store encrypted GitHub credentials server-side only. Never send GitHub tokens to browser JavaScript or MCP tool output.

3. **GitHub integration**
   - One GitHub App configuration per self-hosted MouseClick deployment is the simplest self-hosted default. The deployment owner configures it once; users then sign in normally and can link multiple GitHub accounts.
   - Each API call must use the explicitly selected account and verify resource ownership.
   - Record granted permissions and token expiry. Implement refresh, revocation, unlinking, and reauthorization.
   - Do not request or claim permissions that the GitHub App has not configured.

4. **Codespaces provider**
   - Create/list/inspect/start/stop/delete Codespaces using the selected user's GitHub authorization.
   - Show the GitHub account that owns each Codespace and explain who pays for it.
   - Poll for actual readiness; an accepted create request is not the same as a ready workspace.
   - Never rotate accounts to bypass quotas or billing.

5. **Workspace desktop agent**
   - Runs inside the user's Codespace, not inside the control-plane host.
   - Prepares Linux GUI services (XFCE/Xvfb and a protected remote-display path).
   - Exposes scoped desktop, browser, file, and command tools.
   - Connects outbound to the self-hosted control plane or uses a securely authenticated connection. Do not expose noVNC or desktop control ports publicly without authentication.
   - A command/shell tool is required for installing software and testing projects, but it must be scoped to the Codespace and protected by explicit policy. It must never grant access to the control-plane host or other tenants.

6. **Remote MCP**
   - Keep stdio for local development and direct local use.
   - Add authenticated Streamable HTTP for remote clients.
   - Bind every MCP session to one authenticated user and an authorized workspace. Re-check authorization for each tool call.
   - Support reconnect, session expiry, revocation, and workspace stop/restart behavior.

7. **Visual control**
   - Separate the human live viewer from AI screenshot analysis.
   - Return real screenshots as MCP image content where supported.
   - Record before/after evidence for important actions.
   - Verify visible results after actions; never report success based only on a command being sent.
   - Protect streams and screenshots by tenant/workspace and define retention/deletion rules.

8. **Teams**
   - Roles: deployment owner, team admin, member.
   - Personal GitHub accounts and personal workspaces remain private by default.
   - Shared projects/workspaces require explicit membership and permissions.
   - For a shared Codespace, show the GitHub account that owns it and is billed. Team access does not transfer the Codespaces bill automatically.
   - Add negative tests for cross-team and cross-user access.

9. **Dashboard and languages**
   - Dashboard for account linking, account switching, repositories, Codespaces, team/project sharing, desktop viewer, MCP setup, audit history, and usage status.
   - UI and AI interaction support Arabic, English, Chinese, Dutch, and Japanese.
   - Arabic needs correct RTL layout; the other languages need correct Unicode rendering and locale-aware formatting.
   - Do not create template galleries for the first release. Provide clear setup commands, copy/paste examples, and troubleshooting instructions instead.

## Security and reliability gates before public use

- Per-user and per-team authorization tests on every API, MCP session, viewer, screenshot, and workspace operation.
- Encrypted tokens, key rotation plan, expiry refresh, revocation, unlinking, and session rotation.
- CSRF protection for browser mutations; strict origin handling; secure cookies; rate limits and abuse controls.
- Audit events for account linking, workspace creation/deletion, tool actions, and permission changes. Never log secrets or screenshot contents.
- Idempotency for Codespaces creation and other retryable mutations.
- Explicit confirmations for destructive or externally consequential actions.
- Resource/time limits and clear handling of GitHub quota exhaustion.
- Container isolation, restricted service exposure, outbound network policy, and safe handling of untrusted web pages/files.
- Authenticated live viewer with short-lived credentials and immediate disconnect/revocation.
- Backup/restore and documented behavior when a Codespace is stopped, rebuilt, deleted, or quota-blocked.

## First implementation sequence

1. Resolve PR #8's Cloudflare-only architecture by extracting portable control-plane contracts and storage interfaces. Keep the security primitives that pass review.
2. Add a portable Node HTTP host and authenticated Streamable HTTP MCP endpoint; preserve stdio.
3. Add the Codespaces lifecycle provider and readiness polling.
4. Add the workspace agent connection and authenticated live viewer.
5. Complete token lifecycle, account unlinking, rate limits, audit history, idempotency, and cross-tenant tests.
6. Add team/project sharing with clear ownership and billing.
7. Build the dashboard against the real APIs.
8. Add translations and Arabic RTL.
9. Run real manual tests with a test GitHub App and a disposable Codespace, then document exact installation commands for Docker and supported general-purpose hosts.

## What has not been done in this audit

- No GitHub App OAuth flow was run against a real configured app.
- No real Codespace was created or billed.
- No live desktop was opened through a deployed authenticated viewer.
- No code was changed on `main`, and PR #8 was not merged.
- The reference projects were reviewed at repository/README/package/license level and selected implementation files; this is not a complete line-by-line security audit of those upstream repositories.
