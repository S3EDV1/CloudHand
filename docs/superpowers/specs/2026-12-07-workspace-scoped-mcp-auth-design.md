# Workspace-scoped MCP authorization design

**Status:** implementation plan for PR17  
**Date:** 2026-12-07

## Problem

The current remote MCP preview uses one manually configured bearer token per Codespace process. It is suitable only for a private single-workspace experiment. It is not centrally issued, tied to a linked GitHub account, or revocable from MouseClick.

The product needs a connection credential that is:
- issued only to the signed-in MouseClick user who owns the selected linked GitHub account and Codespace;
- bound to one Codespace name and repository;
- stored only as a hash in the control-plane database;
- revocable centrally;
- validated before every MCP HTTP request;
- compatible with the portable Node host and Cloudflare Worker;
- implemented without another npm dependency.

## Options considered

1. **Keep a static environment bearer token.** Smallest implementation, but no central issuance, ownership checks, or immediate revocation. Rejected for the product path; retained only as a local-development test fixture.
2. **Signed JWTs.** Avoids a control-plane round trip, but introduces signing-key lifecycle and revocation delay or a second revocation lookup. Rejected for this phase.
3. **Opaque random tokens checked by the control plane.** Store only SHA-256 hashes, bind each token to a GitHub account and Codespace, and check revocation on each MCP request. Chosen because it uses existing crypto/database code, has no signing key to distribute, and supports immediate revocation.

## Chosen design

### Token issuance

- Add `mcp_tokens` with an opaque ID, SHA-256 token hash, MouseClick user ID, linked GitHub account ID, GitHub user ID, Codespace name, repository full name, scopes, created/expiry/revocation timestamps, and last-used timestamp.
- The authenticated same-origin API creates a token only after checking that the selected GitHub account belongs to the current MouseClick user and that `GET /user/codespaces/{codespace_name}` returns a Codespace owned by that linked GitHub account.
- Return the raw random token exactly once. Never return or store the raw token in the database, logs, audit events, or dashboard after creation.
- Default lifetime is seven days. A user can revoke a token at any time and create a replacement.
- List responses expose token ID, workspace name, repository, created/expiry/revocation status, and last-used time only.

### Request authorization

- The Codespace MCP process uses GitHub's default `CODESPACE_NAME`, `GITHUB_REPOSITORY`, and `GITHUB_TOKEN` environment variables. GitHub documents these as available in every Codespace; `GITHUB_TOKEN` represents the user who initiated that Codespace.
- Before dispatching an MCP request, the Node adapter sends the MouseClick bearer token, Codespace name, repository, and Codespaces `GITHUB_TOKEN` to the configured MouseClick control-plane `/api/mcp/authorize` endpoint over HTTPS.
- The control plane hashes the MouseClick token, checks it is active and unexpired, compares the Codespace and repository to the stored binding, and verifies the Codespace's GitHub identity by calling `GET /user` with the supplied Codespaces token. The GitHub token is used transiently and is never stored or logged.
- The control plane checks revocation on every MCP request. A short in-memory cache may be used only for the GitHub-token-to-user identity lookup; it must not cache token authorization or revocation results.
- Return a minimal authorization result to the MCP adapter. Do not include GitHub access tokens, MouseClick session cookies, or token hashes in MCP tool context or logs.
- Keep the forwarded Codespaces port private. Continue exact Host validation, optional Origin allowlisting, bounded request bodies, and per-process rate limiting.

### Ownership boundary

This phase authorizes the owner of a linked GitHub account to connect to that owner's Codespace. It does not yet implement team invitations, member roles, shared desktop access, or per-member scopes. Those remain separate explicit gates; do not infer team permissions from possession of an owner token.

## Security requirements

- Token hashes are unique; token IDs are opaque and are not bearer credentials.
- Unlinking a GitHub account cascades to its MCP tokens.
- Revocation and creation are same-origin protected, authenticated, rate-limited, and audited.
- Authorization rejects wrong token, wrong Codespace, wrong repository, wrong GitHub identity, expired token, revoked token, and unlinked account.
- No secret values appear in JSON responses, audit events, CI output, or screenshots.
- Do not fall back to a static token when the control-plane authorization URL or Codespaces identity is missing in production mode.

## Validation

- SQLite integration tests cover token creation, listing, revocation, expiry, account ownership, and workspace binding.
- Worker tests cover the same authorization decisions with a fake D1 implementation.
- Node MCP HTTP tests prove a valid control-plane authorization allows discovery and tool calls, while revoked/expired/wrong-workspace tokens are rejected before tool dispatch.
- CI must pass type checks, Worker tests, Node SQLite integration tests, MCP tests, Codespaces image build, and protected desktop/noVNC smoke test.
- Live GitHub App OAuth and real Codespaces forwarding still require a separately configured manual test; CI mocks do not prove those external credentials work.

## References

- GitHub Codespaces default environment variables: https://docs.github.com/en/codespaces/developing-in-a-codespace/default-environment-variables-for-your-codespace
- GitHub Codespaces REST API, get a Codespace for the authenticated user: https://docs.github.com/en/rest/codespaces/codespaces
- GitHub Codespaces security guidance: https://docs.github.com/en/codespaces/reference/security-in-github-codespaces
