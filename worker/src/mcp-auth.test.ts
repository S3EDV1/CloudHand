import assert from "node:assert/strict";
import test from "node:test";
import { getMcpAccess } from "./mcp-auth.js";

test("read scope enables read tools without granting write access", () => {
  assert.deepEqual(getMcpAccess(["mcp:read"]), {
    canRead: true,
    canWrite: false,
  });
});

test("write scope enables writes only when read scope is also present", () => {
  assert.deepEqual(getMcpAccess(["mcp:read", "mcp:write"]), {
    canRead: true,
    canWrite: true,
  });
  assert.deepEqual(getMcpAccess(["mcp:write"]), {
    canRead: false,
    canWrite: true,
  });
});

test("unknown and empty scopes grant no access", () => {
  assert.deepEqual(getMcpAccess([]), {
    canRead: false,
    canWrite: false,
  });
  assert.deepEqual(getMcpAccess(["profile", "offline_access"]), {
    canRead: false,
    canWrite: false,
  });
});
