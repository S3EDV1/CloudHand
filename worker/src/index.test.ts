import assert from "node:assert/strict";
import test from "node:test";
import { createWorkerPkce, decryptSecret, encryptSecret, randomToken, sha256 } from "./index.js";

const key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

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
