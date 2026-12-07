import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createControlPlaneServer } from "./node-host.mjs";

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

    const health = await fetch(baseUrl);
    assert.equal(health.status, 200);
    assert.match(await health.text(), /MouseClick control plane/);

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
