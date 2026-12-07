import assert from "node:assert/strict";
import test from "node:test";
import type { McpContext } from "@prefecthq/fastmcp-ts/server";
import { WorkspaceRuntime, WorkspaceRuntimeRegistry } from "./workspace-runtime.js";
import { createAuthenticatedRuntimeResolver } from "./authenticated-runtime-resolver.js";

function createRuntimeFactory() {
  let nextDisplay = 200;
  return (identity: { workspaceId: string; userId?: string }) =>
    new WorkspaceRuntime({ ...identity, display: () => `:${nextDisplay++}` });
}

function context(userId: string, workspaceId: string, scopes = ["mcp"]): McpContext {
  return {
    auth: {
      token: "verified-test-token",
      scopes,
      claims: { userId, workspaceId },
    },
    requestId: "test-request",
  } as unknown as McpContext;
}

test("authenticated runtime resolver rejects missing or incomplete verified claims", async () => {
  const registry = new WorkspaceRuntimeRegistry({ createRuntime: createRuntimeFactory() });
  const resolveRuntime = createAuthenticatedRuntimeResolver(registry);

  await assert.rejects(
    resolveRuntime({ auth: undefined, requestId: "no-auth" } as unknown as McpContext, "read"),
    /authentication is required/i,
  );
  await assert.rejects(
    resolveRuntime({ auth: { token: "x", scopes: ["mcp"], claims: { workspaceId: "w1" } }, requestId: "no-user" } as unknown as McpContext, "read"),
    /userId claim/i,
  );
  await assert.rejects(
    resolveRuntime({ auth: { token: "x", scopes: ["mcp"], claims: { userId: "user-1" } }, requestId: "no-workspace" } as unknown as McpContext, "read"),
    /workspaceId claim/i,
  );
  await assert.rejects(
    resolveRuntime(context("user-1", "workspace-1", []), "read"),
    /mcp scope/i,
  );
  await assert.rejects(
    resolveRuntime(context(" user-1", "workspace-1"), "read"),
    /invalid userId/i,
  );
  await assert.rejects(
    resolveRuntime(context("user-1", "workspace-1 "), "read"),
    /invalid workspaceId/i,
  );
  assert.equal(registry.activeCount, 0);
});

test("users never share a runtime even when their workspace IDs match", async () => {
  const registry = new WorkspaceRuntimeRegistry({
    maxActiveRuntimes: 3,
    createRuntime: createRuntimeFactory(),
  });
  const resolveRuntime = createAuthenticatedRuntimeResolver(registry);

  const firstUser = await resolveRuntime(context("user-1", "workspace-1"), "read");
  const secondUser = await resolveRuntime(context("user-2", "workspace-1"), "read");
  const anotherWorkspace = await resolveRuntime(context("user-1", "workspace-2"), "read");
  const sameUserSameWorkspace = await resolveRuntime(context("user-1", "workspace-1"), "control");

  assert.equal(firstUser, sameUserSameWorkspace);
  assert.notEqual(firstUser, secondUser);
  assert.notEqual(firstUser, anotherWorkspace);
  assert.equal(registry.activeCount, 3);

  assert.equal(registry.get({ userId: "user-1", workspaceId: "workspace-1" }), firstUser);
  assert.equal(registry.get({ userId: "user-2", workspaceId: "workspace-1" }), secondUser);

  await registry.closeAll();
});
