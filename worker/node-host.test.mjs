import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createControlPlaneServer } from "./node-host.mjs";

test("portable Node host applies SQLite migrations and serves unauthenticated health route", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mouseclick-control-plane-"));
  const app = await createControlPlaneServer({
    appBaseUrl: "http://localhost:8787",
    dbPath: join(directory, "mouseclick.sqlite"),
    githubClientId: "test-client-id",
    githubClientSecret: "test-client-secret",
    tokenEncryptionKey: Buffer.alloc(32, 7).toString("base64url"),
  });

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
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
