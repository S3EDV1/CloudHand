import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGitHubAppAuthorizationUrl,
  createOAuthState,
  createPkcePair,
  exchangeGitHubAppCode,
  getGitHubUser,
  verifyOAuthState,
} from "./oauth.js";

test("PKCE creates a verifier and S256 challenge", () => {
  const pair = createPkcePair();
  assert.ok(pair.verifier.length >= 43);
  assert.match(pair.challenge, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(pair.verifier, pair.challenge);
});

test("OAuth state is random and comparison rejects mismatch", () => {
  const first = createOAuthState();
  const second = createOAuthState();
  assert.notEqual(first, second);
  assert.equal(verifyOAuthState(first, first), true);
  assert.equal(verifyOAuthState(first, second), false);
  assert.equal(verifyOAuthState(first, ""), false);
});

test("authorization URL includes state, callback, and S256 PKCE", () => {
  const url = new URL(buildGitHubAppAuthorizationUrl({
    clientId: "client-id",
    redirectUri: "https://mouseclick.example/auth/github/callback",
    state: "state-value",
    codeChallenge: "challenge-value",
  }));
  assert.equal(url.origin, "https://github.com");
  assert.equal(url.pathname, "/login/oauth/authorize");
  assert.equal(url.searchParams.get("state"), "state-value");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), "challenge-value");
  assert.equal(url.searchParams.get("allow_signup"), "false");
});

test("authorization URL rejects non-HTTPS external callback", () => {
  assert.throws(() => buildGitHubAppAuthorizationUrl({
    clientId: "client-id",
    redirectUri: "http://example.com/callback",
    state: "state",
    codeChallenge: "challenge",
  }), /HTTPS/);
});

test("token exchange sends PKCE verifier and parses GitHub token", async () => {
  let requestBody: Record<string, string> | undefined;
  const result = await exchangeGitHubAppCode({
    config: {
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "https://mouseclick.example/callback",
    },
    code: "authorization-code",
    codeVerifier: "pkce-verifier",
    fetchImpl: async (_input, init) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, string>;
      return new Response(JSON.stringify({
        access_token: "user-token",
        token_type: "bearer",
        scope: "",
      }), { status: 200 });
    },
  });
  assert.equal(requestBody?.code_verifier, "pkce-verifier");
  assert.equal(result.access_token, "user-token");
});

test("token exchange surfaces provider errors without returning credentials", async () => {
  await assert.rejects(() => exchangeGitHubAppCode({
    config: {
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "https://mouseclick.example/callback",
    },
    code: "bad-code",
    codeVerifier: "pkce-verifier",
    fetchImpl: async () => new Response(JSON.stringify({
      error: "bad_verification_code",
      error_description: "The code has expired.",
    }), { status: 200 }),
  }), /The code has expired/);
});

test("profile lookup uses the user's token and validates the profile", async () => {
  let authorization = "";
  const user = await getGitHubUser("user-token", async (_input, init) => {
    authorization = new Headers(init?.headers).get("Authorization") ?? "";
    return new Response(JSON.stringify({ id: 123, login: "mouseclick-user" }), { status: 200 });
  });
  assert.equal(authorization, "Bearer user-token");
  assert.equal(user.login, "mouseclick-user");
});
