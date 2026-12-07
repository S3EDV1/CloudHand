import assert from "node:assert/strict";
import test from "node:test";
import worker, { createWorkerPkce, decryptSecret, encryptSecret, randomToken, sha256 } from "./index.js";

const key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

class FakeD1 {
  constructor(
    private readonly accountId: string,
    private readonly encryptedToken: string,
    private readonly refreshTokenCiphertext: string | null = null,
    private readonly accessExpiresAt: number | null = null,
    private readonly refreshExpiresAt: number | null = null,
    private readonly requestCount = 1,
  ) {}
  prepare(query: string) {
    let values: unknown[] = [];
    const statement = {
      bind: (...args: unknown[]) => { values = args; return statement; },
      first: async <T>() => {
        if (query.includes("rate_limit_buckets")) return { request_count: this.requestCount } as T;
        if (query.includes("FROM sessions")) {
          return { user_id: "tenant-a", expires_at: Math.floor(Date.now() / 1000) + 3600 } as T;
        }
        if (query.includes("FROM github_accounts")) {
          if (values[0] === this.accountId && values[1] === "tenant-a") {
            return {
              access_token_ciphertext: this.encryptedToken,
              refresh_token_ciphertext: this.refreshTokenCiphertext,
              access_expires_at: this.accessExpiresAt,
              refresh_expires_at: this.refreshExpiresAt,
            } as T;
          }
        }
        return null;
      },
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    return statement;
  }
}

test("Worker PKCE uses a high-entropy verifier and S256 challenge", async () => {
  const pair = await createWorkerPkce();
  assert.ok(pair.verifier.length >= 43);
  assert.equal(pair.challenge, await sha256(pair.verifier));
  assert.notEqual(pair.verifier, pair.challenge);
});
test("AES-GCM secret encryption round-trips and uses fresh IVs", async () => {
  const first = await encryptSecret("sensitive-token", key);
  const second = await encryptSecret("sensitive-token", key);
  assert.notEqual(first, second);
  assert.equal(await decryptSecret(first, key), "sensitive-token");
});
test("encrypted values cannot be decrypted with a different key", async () => {
  const encrypted = await encryptSecret("secret", key);
  const otherKey = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
  await assert.rejects(() => decryptSecret(encrypted, otherKey));
});
test("opaque tokens are URL-safe and independently random", () => {
  const first = randomToken();
  const second = randomToken();
  assert.match(first, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(first, second);
});

test("Codespaces create is scoped to the selected account and verifies repository access", async () => {
  const accountId = "account_123456789012345678";
  const encryptedToken = await encryptSecret("github-user-token", key);
  const env = {
    DB: new FakeD1(accountId, encryptedToken),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
    APP_BASE_URL: "https://mouseclick.example",
    TOKEN_ENCRYPTION_KEY: key,
  };
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; authorization: string | null }> = [];
  globalThis.fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      authorization: new Headers(init?.headers).get("Authorization"),
    });
    if (String(input).endsWith("/repositories/987")) {
      return new Response(JSON.stringify({ id: 987, full_name: "owner/project" }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: 55, name: "quiet-forest", state: "Queued" }), { status: 202 });
  };
  try {
    const response = await worker.fetch(new Request(
      "https://mouseclick.example/api/github/accounts/account_123456789012345678/codespaces",
      {
        method: "POST",
        headers: {
          Cookie: "__Host-mouseclick_session=session-value",
          Origin: "https://mouseclick.example",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ repositoryId: 987, ref: "main" }),
      },
    ), env as never);
    assert.equal(response.status, 202);
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.authorization, "Bearer github-user-token");
    assert.match(calls[1]?.url ?? "", /\/user\/codespaces$/);
    assert.equal(calls[1]?.method, "POST");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Codespaces start and stop call only the selected user's lifecycle endpoints", async () => {
  const accountId = "account_123456789012345678";
  const encryptedToken = await encryptSecret("github-user-token", key);
  const env = {
    DB: new FakeD1(accountId, encryptedToken),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
    APP_BASE_URL: "https://mouseclick.example",
    TOKEN_ENCRYPTION_KEY: key,
  };
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; authorization: string | null }> = [];
  globalThis.fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      authorization: new Headers(init?.headers).get("Authorization"),
    });
    return new Response(JSON.stringify({ name: "quiet-forest", state: "Available" }), { status: 200 });
  };
  try {
    for (const action of ["stop", "start"] as const) {
      const response = await worker.fetch(new Request(
        `https://mouseclick.example/api/github/accounts/${accountId}/codespaces/quiet-forest/${action}`,
        {
          method: "POST",
          headers: {
            Cookie: "__Host-mouseclick_session=session-value",
            Origin: "https://mouseclick.example",
          },
        },
      ), env as never);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        accepted: true,
        codespace: { name: "quiet-forest", state: "Available" },
      });
    }
    assert.equal(calls.length, 2);
    assert.deepEqual(calls.map((call) => call.method), ["POST", "POST"]);
    assert.deepEqual(calls.map((call) => call.url), [
      "https://api.github.com/user/codespaces/quiet-forest/stop",
      "https://api.github.com/user/codespaces/quiet-forest/start",
    ]);
    assert.ok(calls.every((call) => call.authorization === "Bearer github-user-token"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Codespaces start and stop reject cross-origin requests before contacting GitHub", async () => {
  const accountId = "account_123456789012345678";
  const encryptedToken = await encryptSecret("github-user-token", key);
  const env = {
    DB: new FakeD1(accountId, encryptedToken),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
    APP_BASE_URL: "https://mouseclick.example",
    TOKEN_ENCRYPTION_KEY: key,
  };
  const originalFetch = globalThis.fetch;
  let githubCalled = false;
  globalThis.fetch = async () => {
    githubCalled = true;
    return new Response("{}", { status: 200 });
  };
  try {
    for (const action of ["stop", "start"] as const) {
      const response = await worker.fetch(new Request(
        `https://mouseclick.example/api/github/accounts/${accountId}/codespaces/quiet-forest/${action}`,
        {
          method: "POST",
          headers: {
            Cookie: "__Host-mouseclick_session=session-value",
            Origin: "https://attacker.example",
          },
        },
      ), env as never);
      assert.equal(response.status, 403);
    }
    assert.equal(githubCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Codespaces create rejects oversized streamed bodies before contacting GitHub", async () => {
  const accountId = "account_123456789012345678";
  const encryptedToken = await encryptSecret("github-user-token", key);
  const env = {
    DB: new FakeD1(accountId, encryptedToken),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
    APP_BASE_URL: "https://mouseclick.example",
    TOKEN_ENCRYPTION_KEY: key,
  };
  const originalFetch = globalThis.fetch;
  let githubCalled = false;
  globalThis.fetch = async () => {
    githubCalled = true;
    return new Response("[]", { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request(
      "https://mouseclick.example/api/github/accounts/account_123456789012345678/codespaces",
      {
        method: "POST",
        headers: {
          Origin: "https://mouseclick.example",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ repositoryId: 987, padding: "x".repeat(9000) }),
      },
    ), env as never);
    assert.equal(response.status, 413);
    assert.equal(githubCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Codespaces API denies an account ID owned by another MouseClick user", async () => {
  const accountId = "account_123456789012345678";
  const encryptedToken = await encryptSecret("github-user-token", key);
  const env = {
    DB: new FakeD1(accountId, encryptedToken),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
    APP_BASE_URL: "https://mouseclick.example",
    TOKEN_ENCRYPTION_KEY: key,
  };
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response("{}", { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request(
      "https://mouseclick.example/api/github/accounts/other_account_123456789/codespaces",
      { headers: { Cookie: "__Host-mouseclick_session=session-value" } },
    ), env as never);
    assert.equal(response.status, 404);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("expired GitHub user access tokens are rotated before calling the GitHub API", async () => {
  const accountId = "account_123456789012345678";
  const expiredAccess = await encryptSecret("expired-access", key);
  const oldRefresh = await encryptSecret("old-refresh", key);
  const env = {
    DB: new FakeD1(accountId, expiredAccess, oldRefresh, Math.floor(Date.now() / 1000) - 10, Math.floor(Date.now() / 1000) + 86400),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
    APP_BASE_URL: "https://mouseclick.example",
    TOKEN_ENCRYPTION_KEY: key,
  };
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; authorization: string | null; body: string | null }> = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, authorization: new Headers(init?.headers).get("Authorization"), body: typeof init?.body === "string" ? init.body : null });
    if (new URL(url).origin + new URL(url).pathname === "https://github.com/login/oauth/access_token") {
      return new Response(JSON.stringify({
        access_token: "rotated-access",
        refresh_token: "rotated-refresh",
        expires_in: 28800,
        refresh_token_expires_in: 15897600,
        token_type: "bearer",
      }), { status: 200 });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request(
      "https://mouseclick.example/api/github/accounts/account_123456789012345678/repositories",
      { headers: { Cookie: "__Host-mouseclick_session=session-value" } },
    ), env as never);
    assert.equal(response.status, 200);
    assert.equal(calls.length, 2);
    const refreshRequestUrl = new URL(calls[0]?.url ?? "");
    assert.equal(refreshRequestUrl.origin + refreshRequestUrl.pathname, "https://github.com/login/oauth/access_token");
    assert.equal(refreshRequestUrl.searchParams.get("client_id"), "client-id");
    assert.equal(refreshRequestUrl.searchParams.get("grant_type"), "refresh_token");
    assert.equal(refreshRequestUrl.searchParams.get("refresh_token"), "old-refresh");
    assert.equal(calls[0]?.body, null);
    assert.equal(calls[1]?.authorization, "Bearer rotated-access");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GitHub account unlink requires same-origin and revokes credentials before deletion", async () => {
  const accountId = "account_123456789012345678";
  const encryptedToken = await encryptSecret("github-user-token", key);
  const env = {
    DB: new FakeD1(accountId, encryptedToken),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
    APP_BASE_URL: "https://mouseclick.example",
    TOKEN_ENCRYPTION_KEY: key,
  };
  const originalFetch = globalThis.fetch;
  let revokeCalled = false;
  globalThis.fetch = async (input, init) => {
    revokeCalled = true;
    assert.equal(String(input), "https://api.github.com/applications/client-id/grant");
    assert.equal(init?.method, "DELETE");
    assert.equal(JSON.parse(String(init?.body)).access_token, "github-user-token");
    return new Response(null, { status: 204 });
  };
  try {
    const denied = await worker.fetch(new Request(
      "https://mouseclick.example/api/github/accounts/account_123456789012345678",
      { method: "DELETE", headers: { Cookie: "__Host-mouseclick_session=session-value", Origin: "https://attacker.example" } },
    ), env as never);
    assert.equal(denied.status, 403);
    assert.equal(revokeCalled, false);

    const response = await worker.fetch(new Request(
      "https://mouseclick.example/api/github/accounts/account_123456789012345678",
      { method: "DELETE", headers: { Cookie: "__Host-mouseclick_session=session-value", Origin: "https://mouseclick.example" } },
    ), env as never);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, revoked: true });
    assert.equal(revokeCalled, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GitHub account API reads are rate limited before contacting GitHub", async () => {
  const accountId = "account_123456789012345678";
  const encryptedToken = await encryptSecret("github-user-token", key);
  const env = {
    DB: new FakeD1(accountId, encryptedToken, null, null, null, 121),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
    APP_BASE_URL: "https://mouseclick.example",
    TOKEN_ENCRYPTION_KEY: key,
  };
  const originalFetch = globalThis.fetch;
  let githubCalled = false;
  globalThis.fetch = async () => {
    githubCalled = true;
    return new Response("[]", { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request(
      "https://mouseclick.example/api/github/accounts/account_123456789012345678/repositories",
      { headers: { Cookie: "__Host-mouseclick_session=session-value" } },
    ), env as never);
    assert.equal(response.status, 429);
    assert.ok(Number(response.headers.get("Retry-After")) > 0);
    assert.equal(githubCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
