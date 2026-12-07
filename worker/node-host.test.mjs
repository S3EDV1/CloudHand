import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createControlPlaneServer } from "./node-host.mjs";
import { encryptSecret, sha256 } from "./dist/index.js";

const testOptions = (directory) => ({
  appBaseUrl: "http://localhost:8787",
  dbPath: join(directory, "mouseclick.sqlite"),
  githubClientId: "test-client-id",
  githubClientSecret: "test-client-secret",
  tokenEncryptionKey: Buffer.alloc(32, 7).toString("base64url"),
});

test("portable Node host applies migrations and serves public and protected routes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-control-plane-"));
  const options = testOptions(directory);
  const app = await createControlPlaneServer(options);
  let database;

  try {
    await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const address = app.server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const health = await fetch(`${baseUrl}/healthz`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok" });

    const privateRoute = await fetch(`${baseUrl}/api/me`);
    assert.equal(privateRoute.status, 401);
    assert.equal((await privateRoute.json()).error, "Authentication required.");

    const rawSession = "test-session-token-which-is-long-enough";
    const sessionHash = createHash("sha256").update(rawSession).digest("base64url");
    database = new DatabaseSync(options.dbPath);
    database.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run("test-user", new Date().toISOString());
    database.prepare(
      "INSERT INTO github_accounts (id, user_id, github_user_id, login, access_token_ciphertext, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("test-account-123456", "test-user", 42, "mouseclick-test", "encrypted-test-value", new Date().toISOString(), new Date().toISOString());
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(sessionHash, "test-user", Math.floor(Date.now() / 1000) + 600, new Date().toISOString());

    const authenticated = await fetch(`${baseUrl}/api/me`, {
      headers: { Cookie: `__Host-mouseclick_session=${rawSession}` },
    });
    assert.equal(authenticated.status, 200);
    const profile = await authenticated.json();
    assert.equal(profile.userId, "test-user");
    assert.equal(profile.githubAccounts.length, 1);
    assert.equal(profile.githubAccounts[0].login, "mouseclick-test");
    assert.equal("access_token_ciphertext" in profile.githubAccounts[0], false);
  } finally {
    database?.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("portable Node host rejects unsafe origins and malformed encryption keys before opening a database", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-control-plane-invalid-"));
  const options = testOptions(directory);
  try {
    await assert.rejects(
      createControlPlaneServer({ ...options, appBaseUrl: "https://example.com/path" }),
      /APP_BASE_URL must be a clean HTTPS origin/,
    );
    await assert.rejects(
      createControlPlaneServer({ ...options, tokenEncryptionKey: "not-a-valid-key" }),
      /TOKEN_ENCRYPTION_KEY must be base64url encoding/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("portable Node host exposes tenant-scoped session and activity controls", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-session-audit-"));
  const options = testOptions(directory);
  const app = await createControlPlaneServer(options);
  let database;
  try {
    await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const address = app.server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const currentToken = "current-session-token-123456789";
    const otherToken = "other-session-token-1234567890";
    const tenantBToken = "tenant-b-session-token-123456789";
    const currentHash = createHash("sha256").update(currentToken).digest("base64url");
    const otherHash = createHash("sha256").update(otherToken).digest("base64url");
    const tenantBHash = createHash("sha256").update(tenantBToken).digest("base64url");
    const now = Math.floor(Date.now() / 1000);

    database = new DatabaseSync(options.dbPath);
    database.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run("tenant-session-a", new Date().toISOString());
    database.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run("tenant-session-b", new Date().toISOString());
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(currentHash, "tenant-session-a", now + 3600, new Date().toISOString());
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(otherHash, "tenant-session-a", now + 3600, new Date().toISOString());
    for (let index = 0; index < 51; index += 1) {
      const token = `newer-session-${index}-123456789`;
      const tokenHash = createHash("sha256").update(token).digest("base64url");
      const createdAt = new Date(Date.now() + (index + 1) * 1000).toISOString();
      database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
        .run(tokenHash, "tenant-session-a", now + 3600, createdAt);
    }
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(tenantBHash, "tenant-session-b", now + 3600, new Date().toISOString());
    database.prepare("INSERT INTO audit_events (id, user_id, account_id, action, resource_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("event-a1", "tenant-session-a", "account-a", "codespace.create", "repo-42", now);
    database.prepare("INSERT INTO audit_events (id, user_id, account_id, action, resource_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("event-b1", "tenant-session-b", "account-b", "codespace.stop", "space-b", now);
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run("expired-session-hash", "tenant-session-a", now - 1, new Date().toISOString());
    database.prepare("INSERT INTO oauth_transactions (id, state_hash, browser_binding_hash, verifier_ciphertext, mode, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run("expired-oauth", "expired-state-hash", "expired-browser-hash", "encrypted-verifier", "login", null, now - 1, now - 100);
    database.prepare("INSERT INTO rate_limit_buckets (bucket_key, window_start, request_count) VALUES (?, ?, ?)")
      .run("stale-key", now - 180, 1);

    const headers = { Cookie: `__Host-mouseclick_session=${currentToken}` };
    const sessionsResponse = await fetch(`${baseUrl}/api/sessions`, { headers });
    assert.equal(sessionsResponse.status, 200);
    const sessions = await sessionsResponse.json();
    assert.equal(sessions.sessions.length, 50);
    assert.equal(sessions.sessions[0].isCurrent, true);
    assert.equal(sessions.sessions.filter((session) => session.isCurrent).length, 1);
    assert.equal(sessions.sessions.some((session) => "token_hash" in session), false);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM rate_limit_buckets WHERE bucket_key = ?").get("stale-key").count, 0);

    const oauthStart = await fetch(`${baseUrl}/auth/github/start`, { redirect: "manual" });
    assert.equal(oauthStart.status, 302);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?").get("expired-session-hash").count, 0);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM oauth_transactions WHERE id = ?").get("expired-oauth").count, 0);

    const activityResponse = await fetch(`${baseUrl}/api/activity`, { headers });
    assert.equal(activityResponse.status, 200);
    const activity = await activityResponse.json();
    assert.equal(activity.events.length, 1);
    assert.equal(activity.events[0].action, "codespace.create");
    assert.equal(activity.events[0].resourceId, "repo-42");

    const denied = await fetch(`${baseUrl}/api/sessions/revoke-others`, {
      method: "POST",
      headers: { ...headers, Origin: "https://attacker.example" },
    });
    assert.equal(denied.status, 403);

    const revoked = await fetch(`${baseUrl}/api/sessions/revoke-others`, {
      method: "POST",
      headers: { ...headers, Origin: "http://localhost:8787" },
    });
    assert.equal(revoked.status, 200);
    assert.deepEqual(await revoked.json(), { revoked: 52 });

    const remaining = await fetch(`${baseUrl}/api/sessions`, { headers });
    assert.equal((await remaining.json()).sessions.length, 1);
    const otherTenant = await fetch(`${baseUrl}/api/sessions`, {
      headers: { Cookie: `__Host-mouseclick_session=${tenantBToken}` },
    });
    assert.equal(otherTenant.status, 200);
    assert.equal((await otherTenant.json()).sessions.length, 1);
    const otherTenantActivity = await fetch(`${baseUrl}/api/activity`, {
      headers: { Cookie: `__Host-mouseclick_session=${tenantBToken}` },
    });
    assert.equal(otherTenantActivity.status, 200);
    const tenantBEvents = await otherTenantActivity.json();
    assert.equal(tenantBEvents.events.length, 1);
    assert.equal(tenantBEvents.events[0].resourceId, "space-b");
  } finally {
    database?.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});


test("portable Node host rate-limits unauthenticated OAuth routes by the socket peer, not client-supplied IP headers", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-oauth-rate-limit-"));
  const app = await createControlPlaneServer(testOptions(directory));
  try {
    await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const address = app.server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const starts = [];
    for (let index = 1; index <= 31; index += 1) {
      const response = await fetch(`${baseUrl}/auth/github/start`, {
        redirect: "manual",
        headers: { "CF-Connecting-IP": `198.51.100.${index}` },
      });
      starts.push(response.status);
    }
    assert.equal(starts.slice(0, 30).every((status) => status === 302), true);
    assert.equal(starts[30], 429);

    const callbacks = [];
    for (let index = 1; index <= 61; index += 1) {
      const response = await fetch(`${baseUrl}/auth/github/callback?code=invalid&state=invalid`, {
        headers: { "CF-Connecting-IP": `203.0.113.${index}` },
      });
      callbacks.push(response.status);
    }
    assert.equal(callbacks.slice(0, 60).every((status) => status !== 429), true);
    assert.equal(callbacks[60], 429);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});


test("portable Node host serves the dashboard from the same origin as its authenticated API", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-dashboard-host-"));
  const app = await createControlPlaneServer(testOptions(directory));
  try {
    await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const address = app.server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const page = await fetch(`${baseUrl}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type") ?? "", /text\/html/);
    assert.match(await page.text(), /<title>MouseClick \| Dashboard<\/title>/);

    const script = await fetch(`${baseUrl}/app.js`);
    assert.equal(script.status, 200);
    assert.match(script.headers.get("content-type") ?? "", /javascript/);
    assert.match(await script.text(), /api\("\/api\/activity"\)/);

    const styles = await fetch(`${baseUrl}/styles.css`);
    assert.equal(styles.status, 200);
    assert.match(styles.headers.get("content-type") ?? "", /text\/css/);
    assert.match(await styles.text(), /\.management-panel/);

    const head = await fetch(`${baseUrl}/app.js`, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");

    const privateFile = await fetch(`${baseUrl}/worker/src/index.ts`);
    assert.equal(privateFile.status, 404);
    assert.doesNotMatch(await privateFile.text(), /export default/);

    const unauthenticatedApi = await fetch(`${baseUrl}/api/me`);
    assert.equal(unauthenticatedApi.status, 401);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});


test("portable Node host lets a user revoke one of their other sessions without affecting any tenant or the current session", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-individual-session-revoke-"));
  const options = testOptions(directory);
  const app = await createControlPlaneServer(options);
  let database;
  try {
    await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const address = app.server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const currentToken = "current-session-token-123456789";
    const targetToken = "target-session-token-123456789";
    const tenantBToken = "tenant-b-session-token-123456789";
    const currentHash = createHash("sha256").update(currentToken).digest("base64url");
    const targetHash = createHash("sha256").update(targetToken).digest("base64url");
    const tenantBHash = createHash("sha256").update(tenantBToken).digest("base64url");
    const now = Math.floor(Date.now() / 1000);

    database = new DatabaseSync(options.dbPath);
    database.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run("session-owner", new Date().toISOString());
    database.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run("other-tenant", new Date().toISOString());
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(currentHash, "session-owner", now + 3600, new Date().toISOString());
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(targetHash, "session-owner", now + 3600, new Date().toISOString());
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(tenantBHash, "other-tenant", now + 3600, new Date().toISOString());

    const ownerHeaders = { Cookie: `__Host-mouseclick_session=${currentToken}` };
    const sessionsResponse = await fetch(`${baseUrl}/api/sessions`, { headers: ownerHeaders });
    assert.equal(sessionsResponse.status, 200);
    const sessions = await sessionsResponse.json();
    const currentSession = sessions.sessions.find((session) => session.isCurrent);
    const targetSession = sessions.sessions.find((session) => !session.isCurrent);
    assert.equal(typeof currentSession?.sessionId, "string");
    assert.equal(typeof targetSession?.sessionId, "string");
    assert.notEqual(currentSession.sessionId, targetSession.sessionId);
    assert.equal("token_hash" in currentSession, false);
    assert.equal("token_hash" in targetSession, false);

    const wrongOrigin = await fetch(`${baseUrl}/api/sessions/${targetSession.sessionId}`, {
      method: "DELETE",
      headers: { ...ownerHeaders, Origin: "https://attacker.example" },
    });
    assert.equal(wrongOrigin.status, 403);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?").get(targetHash).count, 1);

    const revoked = await fetch(`${baseUrl}/api/sessions/${targetSession.sessionId}`, {
      method: "DELETE",
      headers: { ...ownerHeaders, Origin: "http://localhost:8787" },
    });
    assert.equal(revoked.status, 200);
    assert.deepEqual(await revoked.json(), { revoked: true });
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?").get(targetHash).count, 0);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?").get(currentHash).count, 1);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?").get(tenantBHash).count, 1);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE user_id = ? AND action = ?").get("session-owner", "session.revoke").count, 1);

    const currentRevoke = await fetch(`${baseUrl}/api/sessions/${currentSession.sessionId}`, {
      method: "DELETE",
      headers: { ...ownerHeaders, Origin: "http://localhost:8787" },
    });
    assert.equal(currentRevoke.status, 404);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?").get(currentHash).count, 1);

    const tenantAttempt = await fetch(`${baseUrl}/api/sessions/${currentSession.sessionId}`, {
      method: "DELETE",
      headers: {
        Cookie: `__Host-mouseclick_session=${tenantBToken}`,
        Origin: "http://localhost:8787",
      },
    });
    assert.equal(tenantAttempt.status, 404);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?").get(currentHash).count, 1);
  } finally {
    database?.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});


test("portable Node host safely reapplies the session identifier migration on restart", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-session-migration-restart-"));
  const options = testOptions(directory);
  let first;
  let second;
  try {
    first = await createControlPlaneServer(options);
    await new Promise((resolve) => first.server.listen(0, "127.0.0.1", resolve));
    await first.close();
    first = undefined;
    second = await createControlPlaneServer(options);
    await new Promise((resolve) => second.server.listen(0, "127.0.0.1", resolve));
    await second.close();
    second = undefined;
  } finally {
    if (first) await first.close();
    if (second) await second.close();
    await rm(directory, { recursive: true, force: true });
  }
});


test("GitHub OAuth callback creates a session with an opaque session identifier", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-oauth-session-"));
  const options = testOptions(directory);
  const app = await createControlPlaneServer(options);
  const originalFetch = globalThis.fetch;
  let database;
  try {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url === "https://github.com/login/oauth/access_token") {
        return new Response(JSON.stringify({
          access_token: "github-access-token",
          token_type: "bearer",
          expires_in: 3600,
          refresh_token: "github-refresh-token",
          refresh_token_expires_in: 86400,
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url === "https://api.github.com/user") {
        return new Response(JSON.stringify({
          id: 123456,
          login: "mouseclick-oauth-test",
          avatar_url: "https://avatars.example.test/123456",
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error(`Unexpected GitHub request: ${url}`);
    };

    await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const address = app.server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const now = Math.floor(Date.now() / 1000);
    const state = "oauth-state-for-session-regression-test";
    const browserBinding = "oauth-browser-binding-regression-test";
    const transactionId = "oauth-transaction-session-test";
    const verifierCiphertext = await encryptSecret("pkce-verifier-for-test", options.tokenEncryptionKey);

    database = new DatabaseSync(options.dbPath);
    database.prepare(
      "INSERT INTO oauth_transactions (id, state_hash, browser_binding_hash, verifier_ciphertext, mode, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, 'login', NULL, ?, ?)",
    ).run(
      transactionId,
      await sha256(state),
      await sha256(browserBinding),
      verifierCiphertext,
      now + 600,
      now,
    );

    const callback = await originalFetch(
      `${baseUrl}/auth/github/callback?state=${encodeURIComponent(state)}&code=test-authorization-code`,
      {
        redirect: "manual",
        headers: { Cookie: `__Host-mouseclick_oauth_${transactionId}=${browserBinding}` },
      },
    );
    assert.equal(callback.status, 302);

    const cookies = callback.headers.getSetCookie();
    const sessionCookie = cookies.find((cookie) => cookie.startsWith("__Host-mouseclick_session="));
    assert.ok(sessionCookie, "OAuth callback should set a MouseClick session cookie");
    const rawSession = sessionCookie.split(";", 1)[0].split("=", 2)[1];
    assert.ok(rawSession);

    const tokenHash = createHash("sha256").update(rawSession).digest("base64url");
    const session = database.prepare(
      "SELECT user_id, expires_at FROM sessions WHERE token_hash = ?",
    ).get(tokenHash);
    assert.ok(session, "OAuth callback should persist the session");
    const identifier = database.prepare(
      "SELECT session_id FROM session_identifiers WHERE token_hash = ?",
    ).get(tokenHash);
    assert.match(identifier?.session_id ?? "", /^[a-f0-9]{32}$/);

    const listed = await originalFetch(`${baseUrl}/api/sessions`, {
      headers: { Cookie: `__Host-mouseclick_session=${rawSession}` },
    });
    assert.equal(listed.status, 200);
    const payload = await listed.json();
    assert.equal(payload.sessions.length, 1);
    assert.equal(payload.sessions[0].sessionId, identifier.session_id);
    assert.equal(payload.sessions[0].isCurrent, true);
  } finally {
    globalThis.fetch = originalFetch;
    database?.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
