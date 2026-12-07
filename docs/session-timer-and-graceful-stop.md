# Codespace session timer and graceful stop

## Product behavior

A session timer is a server-owned deadline for one running Codespace. The user or AI may start it with a duration in minutes or hours, extend it by a requested amount, and inspect the remaining time. The dashboard displays the same deadline that the server enforces.

The timer starts only after GitHub confirms that the selected Codespace is running. It is attached to the existing workspace and linked GitHub account; it must never create a replacement Codespace.

When the deadline approaches, MouseClick reports the remaining time to the connected AI client and shows a dashboard warning. Suggested reminder points are 10, 5, and 1 minute before expiry. A disconnected ChatGPT conversation cannot be assumed to receive a proactive message; dashboard/browser notifications are a separate channel and require browser permission where applicable.

## Required shutdown sequence

Expiry is not an immediate GitHub Stop call. It starts a two-phase shutdown:

1. Atomically change the timer from `running` to `preparing_stop` and reject new workspace operations.
2. Signal the workspace runtime through an authenticated control-plane bridge.
3. The runtime drains in-flight MCP operations and waits for the workspace operation queue to become idle.
4. The runtime asks the AI to finish pending work and save changed files to the workspace filesystem. The save operation must not create a Git commit or push changes.
5. The runtime verifies the save/checkpoint result and returns an acknowledgement bound to the exact user, workspace, Codespace, and timer generation.
6. Only after a valid acknowledgement does the control plane call GitHub's Stop endpoint.
7. The same Codespace remains stored and can later be started again.

If the runtime cannot be reached, the save fails, or the acknowledgement does not match the current timer generation, MouseClick must not claim that work was saved. The safe default is to leave the Codespace running, mark the timer as `needs_attention`, and notify the user. A future configurable maximum drain period may be added, but it must not silently force-stop an unacknowledged workspace.

Saving means persisting file changes to the Codespace filesystem. It does not mean Git commit, push, or publishing. Closing a browser tab or editor cannot be treated as proof that every unsaved GUI buffer was saved; the runtime must report any save limitation.

## Timer state machine

- `running`: deadline is active and can be extended.
- `preparing_stop`: deadline passed; new work is blocked while the runtime drains and saves.
- `stopping`: valid save acknowledgement received; GitHub Stop request is in progress.
- `stopped`: GitHub confirms the Codespace is stopped; the timer is complete.
- `needs_attention`: safe shutdown could not be confirmed or GitHub returned an error.
- `cancelled`: user explicitly cancelled the timer before shutdown began.

Every timer update increments a generation/version. The alarm and save acknowledgement must compare that generation so an extension racing with expiry cannot be overwritten by an old alarm. Stop requests must be idempotent and must never call Delete.

## Cloudflare implementation direction

Use one SQLite-backed Durable Object per MouseClick workspace, with a Durable Object Alarm for the deadline and D1 as the ownership/account record. Alarms persist across Worker restarts and are delivered at least once; the handler must therefore be idempotent. A single Durable Object has one alarm at a time, which is sufficient for one active timer per workspace. Rescheduling an extension replaces the previous alarm.

SQLite-backed Durable Objects are available on Cloudflare Workers Free. Cloudflare's pricing page, last updated November 13, 2026, lists these Free-plan limits: 100,000 Durable Object requests/day, 13,000 GB-seconds/day, 5 million SQLite rows read/day, 100,000 rows written/day, and 5 GB total SQLite storage. The Free plan supports SQLite-backed Durable Objects only; the key-value-backed Durable Object storage option is not available on Free. If a Free-plan limit is exceeded, further operations of that type fail rather than automatically billing an overage. Do not enable paid billing or silently upgrade the account. If a quota is exhausted, surface the failure rather than claiming a timer is armed. See [Cloudflare Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [limits](https://developers.cloudflare.com/durable-objects/platform/limits/).

The existing `worker/wrangler.example.toml` is only a deployment template. No Cloudflare resource, Durable Object namespace, or deployment is created by this design document.

## Required authenticated control-plane bridge

The workspace-local MCP server cannot be the only timer controller: stopping its own Codespace would terminate the server before it can restart that environment. A separate always-available MCP/control-plane endpoint is required for AI clients such as ChatGPT.

### Runtime bootstrap and identity

GitHub documents these default Codespaces environment variables: `CODESPACE_NAME`, `GITHUB_USER`, `GITHUB_REPOSITORY`, and `GITHUB_TOKEN`. The token is a signed user token for GitHub API calls and is regenerated when the Codespace starts again.

The proposed bootstrap flow is:

1. A workspace record is created when MouseClick creates a Codespace, or when the user explicitly attaches an existing Codespace after MouseClick verifies ownership through the selected linked GitHub account.
2. A background runtime agent starts from the repository's Dev Container `postStartCommand`; it is independent of the AI client's stdio MCP process.
3. The agent sends `CODESPACE_NAME` and `GITHUB_TOKEN` to a private MouseClick registration endpoint over HTTPS. It never sends the token to the AI client or writes it to logs.
4. MouseClick validates the token with GitHub's `GET /user`, resolves the GitHub user ID to a linked account, and requires an exact server-owned workspace-to-account-to-Codespace match.
5. MouseClick issues a short-lived, workspace-bound runtime credential. The agent uses it to establish an outbound authenticated WebSocket to the workspace's Durable Object. The credential is renewed after every Codespace restart because `GITHUB_TOKEN` changes.
6. The Durable Object stores timer state and the alarm outside the Codespace. It signals the connected runtime agent at expiry and accepts only an acknowledgement for the active timer generation.

Security limitation: GitHub documents `GITHUB_TOKEN` as a signed token representing the user in the Codespace, with permissions scoped according to the repository. The documented `CODESPACE_NAME` environment variable is a name, not a cryptographic attestation. The available documentation does not establish an API claim that lets MouseClick verify that a registration request originated from that exact Codespace instance. Therefore, validating `GITHUB_TOKEN` with `GET /user` plus trusting a submitted `CODESPACE_NAME` proves the GitHub account and a claimed name, but does not independently prove the runtime instance. **Do not implement or accept runtime registration on that basis alone.**

A per-Codespace pairing proof is still an unresolved requirement. A candidate is a random, single-use, short-lived pairing secret generated for the server-owned workspace and entered only inside the intended Codespace; the user experience, safe delivery, storage, replay protection, and threat model must be reviewed before implementation. Do not substitute a repository-wide Codespaces secret, a caller-supplied workspace ID, or the environment variable alone as instance proof.

Repository code running inside a Codespace can access that Codespace's `GITHUB_TOKEN` and any runtime pairing secret injected into its environment. Treat both as exposed to code running in that workspace; never log them, never return them to MCP clients, store only hashes server-side, and rotate/revoke runtime credentials on re-pairing. This does not protect against malicious code already running inside the same Codespace.

Filesystem save acknowledgement can confirm that queued MouseClick operations have drained and filesystem writes have been flushed. It cannot prove that an unrelated GUI application's unsaved in-memory document was saved. Such a limitation must be included in the acknowledgement and surfaced to the user; it must not be described as a complete save.

That bridge must:
- Authenticate each MCP client and derive MouseClick user identity from verified credentials, not tool arguments.
- Resolve the workspace and linked GitHub account from server-side records.
- Expose timer start, extend, status, and cancel operations, plus safe Codespace start/stop.
- Deliver a signed, short-lived shutdown request to the matching workspace runtime and verify its acknowledgement.
- Reject stale generations, cross-user workspace references, arbitrary Codespace names, and account switching through tool arguments.
- Keep external website WebMCP tools separate from MouseClick account/workspace administration.

The current repository has no production per-user MCP credential issuer or authenticated runtime control channel. Therefore the full unattended timer-to-save-to-stop flow is not implemented yet. Do not expose a timer UI as operational until the bridge and end-to-end tests exist.

## Platform references checked for this design

- [GitHub Codespaces default environment variables](https://docs.github.com/en/codespaces/developing-in-a-codespace/default-environment-variables-for-your-codespace) documents `CODESPACE_NAME`, `GITHUB_TOKEN`, and `GITHUB_USER`.
- [Security in GitHub Codespaces](https://docs.github.com/en/codespaces/reference/security-in-github-codespaces) documents that the token represents the user, is assigned when a Codespace is created or restarted, and has repository-dependent permissions.
- [GitHub Codespaces REST API](https://docs.github.com/en/rest/codespaces/codespaces) documents the per-user Codespaces lookup and lifecycle endpoints.
- [Cloudflare Durable Object Alarms](https://developers.cloudflare.com/durable-objects/api/alarms/) documents one alarm per object and at-least-once delivery with retries.
- [Cloudflare SQLite-backed Durable Object Storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) documents the storage APIs available to SQLite-backed classes.
- [Cloudflare Durable Object testing](https://developers.cloudflare.com/durable-objects/examples/testing-with-durable-objects/) documents the Vitest integration for testing storage, RPC, and alarms.

These references establish the platform APIs described here. They do not establish the missing per-Codespace instance attestation or prove a production runtime bridge.

## Verification gates

- Timer survives Worker and Durable Object restarts.
- Start, extension, cancellation, and expiry are idempotent.
- Extension racing with expiry cannot cause an early stop.
- User A cannot inspect, extend, cancel, or stop User B's workspace.
- Expiry blocks new operations, drains active operations, and waits for a matching save acknowledgement.
- Missing runtime, failed save, stale acknowledgement, GitHub permission failure, quota exhaustion, and GitHub API errors never produce a false `stopped` or `saved` status.
- GitHub Stop is called only after the save acknowledgement; GitHub Delete is never called.
- The same stopped Codespace can be started and its persisted files remain available.
- Tests use mocked GitHub responses and local Durable Object alarm tests; live billing and Codespaces operations require separate explicit approval.
