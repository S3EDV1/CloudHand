import assert from "node:assert/strict";
import test from "node:test";
import type { McpContext } from "@prefecthq/fastmcp-ts/server";
import { WorkspaceRuntime, WorkspaceRuntimeRegistry } from "./workspace-runtime.js";
import { createAuthenticatedRuntimeResolver } from "./authenticated-runtime-resolver.js";

function createRuntimeFactory() {
  let nextDisplay = 200;
  return (identity: { workspaceId: string }) =>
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
  const resolveRuntime = createAuthenticatedRuntimeResolver(registry, async () => true);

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

test("authorized members of one workspace share its runtime, while different workspaces stay isolated", async () => {
  const registry = new WorkspaceRuntimeRegistry({
    maxActiveRuntimes: 2,
    createRuntime: createRuntimeFactory(),
  });
  const authorized = new Set([
    "user-1:workspace-1",
    "user-2:workspace-1",
    "user-1:workspace-2",
  ]);
  const resolveRuntime = createAuthenticatedRuntimeResolver(
    registry,
    async (_context, userId, workspaceId) => authorized.has(`${userId}:${workspaceId}`),
  );

  const firstMember = await resolveRuntime(context("user-1", "workspace-1"), "read");
  const secondMember = await resolveRuntime(context("user-2", "workspace-1"), "read");
  const otherWorkspace = await resolveRuntime(context("user-1", "workspace-2"), "read");

  assert.equal(firstMember, secondMember);
  assert.notEqual(firstMember, otherWorkspace);
  assert.equal(registry.activeCount, 2);

  authorized.delete("user-1:workspace-1");
  await assert.rejects(
    resolveRuntime(context("user-1", "workspace-1"), "read"),
    /not authorized/i,
  );
  assert.equal(registry.get({ workspaceId: "workspace-1" }), firstMember);
  assert.equal(firstMember.isClosed, false);

  await registry.closeAll();
});
