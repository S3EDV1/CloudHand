import assert from "node:assert/strict";
import test from "node:test";
import worker, { createWorkerPkce, decryptSecret, encryptSecret, randomToken, sha256 } from "./index.js";

const key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

class FakeD1 {
  constructor(private readonly accountId: string, private readonly encryptedToken: string) {}
  prepare(query: string) {
    let values: unknown[] = [];
    return {
      bind: (...args: unknown[]) => { values = args; return thisStatement; },
      first: async <T>() => {
        if (query.includes("FROM sessions")) return { user_id: "tenant-a", expires_at: Math.floor(Date.now() / 1000) + 3600 } as T;
        if (query.includes("FROM github_accounts")) {
          if (values[0] === this.accountId && values[1] === "tenant-a") {
            return { access_token_ciphertext: this.encryptedToken } as T;
          }
          return null;
        }
        return null;
      },
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    const thisStatement = {
      bind: (...args: unknown[]) => { values = args; return thisStatement; },
      first: async <T>() => {
        if (query.includes("FROM sessions")) return { user_id: "tenant-a", expires_at: Math.floor(Date.now() / 1000) + 3600 } as T;
        if (query.includes("FROM github_accounts")) {
          if (values[0] === this.accountId && values[1] === "tenant-a") {
            return { access_token_ciphertext: this.encryptedToken } as T;
          }
          return null;
        }
        return null;
      },
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    return thisStatement;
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
