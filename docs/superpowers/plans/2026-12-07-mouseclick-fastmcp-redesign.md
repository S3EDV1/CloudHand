# MouseClick FastMCP redesign implementation plan

Date: 2026-12-07
Base: PR #14 head `83b85444725367f9c9e6c052d54659849f904838`
Target PR base: `main`
Design: `docs/superpowers/specs/2026-12-07-mouseclick-fastmcp-redesign.md`

## Work rules

- Use test-first changes and verify each step with fresh command output.
- No merges or deployments.
- Keep old PRs open as historical branches until the replacement PR is reviewed.
- Do not add unrelated features, paid services, or credentials to Git.
- Use the current official FastMCP TS docs for the exact version installed.
- Every task ends with typecheck, focused tests, and a clear evidence note.

## Phase 0 — Baseline and compatibility contract

1. Inventory every MCP tool, schema, return content, browser behavior, desktop behavior, API route, migration, and dashboard action.
2. Review the five approved reference repositories and record what is applied, deferred, or not applicable in `docs/reference-review.md`.
3. Capture golden compatibility fixtures for MCP tool discovery and deterministic validation/error cases.
4. Repair the test script so it discovers tests recursively; prove the existing CI regression is caught by the test command.
5. Record current runtime constraints and container startup behavior.

Acceptance: inventory checked into docs; full current test command actually discovers nested tests; baseline CI on this branch is green or failures are explicitly triaged.

## Phase 1 — FastMCP TS adoption

1. Add `@prefecthq/fastmcp-ts` as the selected MCP framework, pin a verified compatible version, and update the lockfile.
2. Create a FastMCP server factory that registers all current tools with equivalent Zod schemas and MCP image outputs.
3. Add compatibility tests for tool names, descriptions, input schemas, success results, errors, and image payloads.
4. Keep stdio as the default transport and run the MCP conformance suite.
5. Add HTTP transport behind a disabled-by-default configuration flag; do not expose it publicly yet.
6. Add verifier unit tests for missing/invalid/expired/revoked credentials, claims, scopes, and workspace binding.

Acceptance: FastMCP stdio behaves like the old server; FastMCP conformance passes; HTTP remains closed unless explicitly configured and authenticated.

## Phase 2 — Workspace-scoped runtime

Detailed design: `docs/superpowers/specs/2026-12-07-workspace-runtime-isolation.md`.

1. [x] Replace module-global browser variables with a `BrowserSession` owned by one workspace runtime.
2. [x] Replace desktop operations/global locks with a workspace-scoped desktop adapter and shared per-workspace operation queue.
3. [x] Make every MCP tool resolve a runtime from the current FastMCP request context when a resolver is configured; add a resolver that requires verified `mcp`, `userId`, and `workspaceId` claims plus a current membership authorizer; authorized members share the same workspace runtime.
4. [x] Add tests for independent browser sessions, desktop displays, queues, request-scoped runtime resolution, registry isolation, and atomic screenshot/size capture.
5. [~] Add deterministic close on browser/runtime close and server shutdown; registry exposes workspace close. Membership revocation blocks only the revoked member and must not close a shared runtime. Wiring Codespaces stop and persistent-credential revocation remains for Phases 3–4.

The private HTTP preview still injects one explicit local runtime because its temporary static token has no userId claim. It is not multi-user yet.

Acceptance: core runtime isolation, request resolution, queue, and cleanup tests pass. Lifecycle hooks must be connected to real workspace stop and auth-revocation events before multi-user release.

## Phase 3 — Persistent credentials and remote MCP

1. Add a migration for hashed, expiring, revocable MCP credentials bound to user/project/workspace and scopes.
2. Add dashboard API endpoints to issue (one-time display), list metadata, rotate, and revoke credentials.
3. Integrate the FastMCP verifier with the persistent credential store.
4. Add same-origin, Host/origin validation, body limits, rate limits, audit records, and no-store headers for credential operations.
5. Add Streamable HTTP integration tests for unauthorized, revoked, expired, wrong-workspace, and valid clients.
6. Add supported-client setup instructions; do not promise clients without verified remote MCP support.

Acceptance: authenticated remote MCP passes all positive and negative integration tests; no credential is stored or returned after issuance.

## Phase 4 — Individual workspace ownership

Shared projects, teams, memberships, invitations, and role matrices are explicitly out of scope.

1. Bind every workspace and Codespace record to exactly one authenticated MouseClick user and one linked GitHub account.
2. Verify ownership server-side for every list, create, start, stop, delete, viewer, and MCP operation.
3. Ensure Codespaces are created through the selected user's GitHub token so GitHub bills the owning user account.
4. Ensure the runtime registry is keyed by the verified user/workspace pair and cannot return another user's browser, desktop, display, screenshots, or operation queue.
5. Add cross-user isolation tests for matching workspace IDs, account switching, token revocation, and resource cleanup.

Acceptance: every user can manage only their own GitHub accounts and Codespaces; separate users never share a live runtime; billing ownership is visible and matches the selected GitHub account.

## Phase 5 — Authenticated live viewer and evidence

1. Design a workspace-scoped viewer ticket flow with short expiry, one-time use, revocation, and no long-lived URL credentials.
2. Implement authenticated WebSocket proxying to the workspace's private noVNC endpoint.
3. Add connect/pause/resume/disconnect/expired/error UI states and an observation indicator.
4. Add evidence/task schema and APIs for actual before/after PNGs and metadata, with explicit retention and deletion.
5. Capture real screenshots in integration tests and verify image bytes/dimensions; test cross-user/workspace rejection.
6. Ensure no image/video bytes or tokens enter logs.

Acceptance: live viewer and evidence timeline work against a real isolated workspace; unauthorized connections fail.

## Phase 6 — Browser/network and platform hardening

1. Review DNS resolution, rebinding, IPv4/IPv6, redirects, subresources, downloads, proxy configuration, and container egress.
2. Apply network-level egress restrictions; hostname string checks alone are not sufficient.
3. Review Chromium sandboxing and remove `--no-sandbox` if the container can run Chromium safely with its sandbox; document any unavoidable exception.
4. Review desktop Xauthority, VNC authentication, port binding, process lifecycle, and emergency stop.
5. Add dependency audit and container scanning using free GitHub Actions tooling.
6. Review audit retention, backups, restore, data deletion, and operational recovery.

Acceptance: documented threat model and security tests cover the identified paths; no high/critical issue remains unresolved.


## Phase 7 — Dual WebMCP integration

1. Add a small browser-side WebMCP adapter using native `document.modelContext` feature detection; keep the dashboard dependency-free and do not add a polyfill or MCP bridge dependency without owner approval.
2. Register dashboard read-only tools only after live GitHub authentication and server-side authorization context are confirmed. Unregister them on sign-out or authorization-context changes; never expose preview/demo data.
3. Add tests for tool registration lifecycle, role scoping, signed-out behavior, and demo-mode behavior.
4. Add active-page WebMCP discovery to the workspace browser. Preserve tool origin and page identity, bound tool count/schema sizes, and default to same-origin descendants only.
5. Treat page tool metadata and results as untrusted. Re-discover before execution and reject stale/page-changed tools. Do not use site-provided annotations as authorization.
6. Build a trusted one-time approval flow outside the external page: persist a pending request bound to the authenticated user, project, workspace, page origin, tool name, exact argument digest, and short expiry; show the untrusted page/tool metadata and arguments in the dashboard; require an explicit approve or deny action from an authorized user.
7. Add a separate MCP execution operation that consumes the one-time approval, re-discovers the tool, verifies the active page/origin and exact argument digest have not changed, and rejects replay, expiry, navigation, revocation, or cross-workspace attempts. Every external website tool call requires approval; site annotations never bypass it.
8. Do not let page tools reach MouseClick management APIs. Verify unsupported-browser fallback keeps existing Playwright/DOM and desktop tools working; add tests for no API, malformed metadata, origin changes, tool removal, spoofed approvals, replay, and expiry.
9. Document current WebMCP draft status and browser support limits.

Acceptance: dashboard read-only tools are live-user and role-scoped; external-page discovery is origin-bound and untrusted; no external tool can bypass user confirmation or reach management APIs; unsupported browsers keep the existing automation path.

## Phase 8 — Dashboard and product QA

1. Audit current dashboard screenshots and flows on desktop and mobile.
2. Redesign only where evidence identifies usability or visual hierarchy issues; maintain five languages (Arabic, English, Chinese, Dutch, Japanese).
3. Verify RTL, keyboard navigation, focus, contrast, touch targets, loading/empty/error/permission states, and responsive layouts.
4. Connect all visible controls to real APIs; remove fake data and inert actions from live mode.
5. Run end-to-end flows from GitHub login through workspace creation, MCP connection, desktop viewing, evidence, and revocation.

Acceptance: screenshot-backed UX report and passing automated end-to-end flows on the exact candidate.

## Phase 9 — Real external integrations and release evidence

1. Provide a safe test-environment setup guide for a user-owned GitHub App; never ask the owner to paste secrets into chat.
2. Run live OAuth, refresh rotation, grant revocation, linked-account, and Codespaces lifecycle tests using test credentials stored only in GitHub Actions secrets or a local secret manager.
3. Record which integrations were live versus mocked.
4. Request independent code/security review and fix all critical/important findings.
5. Create a temporary validation evidence folder for the external tester only after implementation stabilizes. Include test commands, raw logs with secrets scrubbed, screenshots, environment metadata, and a checklist. Delete it only after the owner reviews the report and confirms deletion.
6. Do not merge PRs or deploy until the owner explicitly approves.

Acceptance: independent report verifies every requirement; exact candidate CI green; known limitations are documented; owner gives merge/deploy approval separately.

## Risks and blockers

- FastMCP is a protocol framework, not a workspace isolation engine. Isolation remains MouseClick's responsibility.
- The official Python FastMCP package is not the chosen runtime; use Prefect's official TypeScript counterpart to avoid a needless language rewrite.
- A Codespace typically represents one workspace runtime. Multiple users require distinct Codespaces/runtime processes and scoped credentials.
- Live OAuth/Codespaces tests require the owner's GitHub App test configuration; never fabricate these results.
- noVNC viewer proxying requires WebSocket lifecycle and origin/auth tests, not just an HTTP smoke test.
- The current Node host and Worker adapter have different runtime capabilities; Workers cannot host the persistent Linux desktop.
