# GitHub App authentication and Codespaces integration

## Scope of this stage

This stage adds tested TypeScript integration primitives. It does not yet provide a deployed web callback, durable login sessions, encrypted token storage, linked-account database, or dashboard. Do not describe sign-in or Codespaces management as production-ready until those layers exist.

## GitHub App configuration

Create one GitHub App for MouseClick and enable the user authorization (OAuth) flow. Configure an exact HTTPS callback URL for the eventual control-plane service. Keep the App Client ID and Client Secret in server-side secrets; never put them in browser code, Git, or logs.

The user authorization flow implemented by `src/github/oauth.ts` is:

1. Generate a cryptographically random `state` and a PKCE verifier/challenge pair.
2. Persist `state` and the verifier in a short-lived, server-side, single-use login transaction bound to the initiating browser session.
3. Redirect to the GitHub App authorization URL using `code_challenge_method=S256`.
4. On callback, compare the returned state with the stored state using `verifyOAuthState`. Reject missing, mismatched, expired, or already-consumed transactions.
5. Exchange the one-time authorization code server-side with the matching PKCE verifier.
6. Fetch the authenticated GitHub profile using the resulting user access token.
7. Create or link the MouseClick identity only after the callback transaction succeeds.

The current library exposes steps 1, 3, 5, and 6 as reusable functions. The HTTP routes and transaction store are deliberately not faked inside the stdio MCP process.

## Token and account storage requirements

Before public use, implement a Cloudflare control plane with D1 metadata and a dedicated encryption design for GitHub user access and refresh tokens. Store tokens encrypted at rest using a key held only as a deployment secret, use authenticated encryption with key versioning, and never return tokens to the browser. Store token expiry and refresh metadata where provided by GitHub. Refresh tokens server-side and handle revocation/expiry. A user may link multiple GitHub identities; each connection must have a stable internal ID and unique GitHub user ID, and must be independently revocable.

Every database query must be scoped by the authenticated MouseClick user ID. Never select a GitHub token by username alone. Never reuse one user's token for another user.

## Codespaces API

The client in `src/github/codespaces.ts` accepts the selected linked account's user access token per call. It supports listing, creating, getting, starting, stopping, and deleting Codespaces. It does not persist tokens or claim ownership based on client-supplied IDs.

GitHub App permissions should be configured minimally:
- Repository **Codespaces: read** for listing and inspecting the user's Codespaces.
- Repository **Codespaces: write** for creating and deleting Codespaces.
- Repository **Codespaces lifecycle admin: write** for starting and stopping Codespaces.

The create operation requires a repository ID that the selected GitHub account can access. The backend must verify repository ownership/access using that same account before presenting or accepting the create action. Do not silently select a different linked account.

A create request can return `201` or `202`; treat both as accepted/queued states and poll GitHub for authoritative lifecycle status. Never mark a workspace ready based only on the create response.

## Required next implementation

1. Cloudflare Worker control plane and exact OAuth start/callback routes.
2. D1 schema and migrations for users, GitHub identities, OAuth transactions, workspaces, and sessions.
3. Server-side token encryption, expiry/refresh, revocation, and per-user authorization.
4. Repository listing and permission checks per linked GitHub identity.
5. Codespaces lifecycle routes with idempotency, rate limits, audit events, and authoritative status refresh.
6. Integration tests for CSRF/state replay, account-linking collisions, token isolation, expired/revoked tokens, GitHub 401/403/404/202 responses, and cross-tenant access denial.

## Local verification

Run:

```bash
npm run typecheck
npm test
npm run build
```

All GitHub API tests use mocked `fetch`; they verify request shape and error handling without creating real Codespaces or consuming a user's quota.
