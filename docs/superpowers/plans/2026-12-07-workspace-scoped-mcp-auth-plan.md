# Workspace-scoped MCP authorization implementation plan

**Design:** `docs/superpowers/specs/2026-12-07-workspace-scoped-mcp-auth-design.md`

## Task 1: Persist opaque MCP credentials
- Add a forward-only D1/SQLite migration for `mcp_tokens`.
- Include foreign keys to `users` and `github_accounts`, unique token hashes, workspace binding, expiry/revocation, scopes, and last-used timestamp.
- Validate migration idempotency and foreign keys in CI.

## Task 2: Add authenticated token management APIs
- Create a token only for a Codespace verified through the selected linked GitHub account.
- List tokens without exposing hashes or raw credentials.
- Revoke a token by opaque ID with same-origin protection, rate limits, tenant checks, and audit logging.
- Ensure unlinking the GitHub account removes its tokens.

## Task 3: Add unauthenticated MCP authorization endpoint
- Accept a MouseClick bearer token plus Codespaces identity proof.
- Verify token hash, expiry, revocation, user/account ownership, Codespace name, repository, and GitHub identity.
- Never persist the Codespaces `GITHUB_TOKEN`.
- Rate-limit authorization requests and update last-used metadata.

## Task 4: Connect the Node MCP adapter to the control plane
- Replace production static-token verification with a remote verifier configured by control-plane URL and Codespaces environment.
- Keep test-only verifier injection for deterministic unit tests.
- Do not dispatch MCP requests when authorization fails or identity environment is missing.
- Preserve existing Host, Origin, request-size, and request-rate protections.

## Task 5: Verify end-to-end authorization
- Worker tests for valid, expired, revoked, wrong-account, wrong-workspace, wrong-repository, and wrong-GitHub-identity cases.
- SQLite integration tests for token lifecycle and tenant isolation.
- MCP HTTP tests for successful discovery/tool calls and rejection before dispatch.
- Test revocation is observed on the next MCP request; do not cache authorization decisions.
- Run all repository CI checks.

## Task 6: Update setup and security documentation
- Replace static-token setup instructions with control-plane token issuance and Codespaces identity requirements.
- Document private port forwarding, one-time token display, expiry, revocation, and no-team-sharing boundary.
- Keep a clear list of manual checks requiring a real GitHub App and Codespaces account.

## Out of scope for this PR
- Team invitations and roles.
- Authenticated dashboard desktop viewer and persisted screenshot/evidence timeline.
- Audit retention policy and webhook-driven GitHub App revocation.
- Production deployment or merging the PR stack.
