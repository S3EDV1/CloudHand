import assert from "node:assert/strict";
import test from "node:test";
import type { McpContext } from "@prefecthq/fastmcp-ts/server";
import { WorkspaceRuntimeRegistry } from "./workspace-runtime.js";
import { createAuthenticatedRuntimeResolver } from "./authenticated-runtime-resolver.js";

function createRuntimeFactory() {
  let nextDisplay = 200;
  return (identity: { userId: string; workspaceId: string }) =>
    new WorkspaceRuntime({ ...identity, display: () => `:${nextDisplay++}` });
}

function context(claims: Record<string, unknown>): McpContext {
  return {
    auth: {
      token: "verified-test-token",
      scopes: ["mcp"],
      claims,
    },
    requestId: "test-request",
  } as unknown as McpContext;
}

test("authenticated runtime resolver rejects missing or incomplete verified claims", () => {
  const registry = new WorkspaceRuntimeRegistry({ createRuntime: createRuntimeFactory() });
  const resolveRuntime = createAuthenticatedRuntimeResolver(registry);

  assert.throws(
    () => resolveRuntime({ auth: undefined, requestId: "no-auth" } as unknown as McpContext),
    /authentication is required/i,
  );
  assert.throws(() => resolveRuntime(context({ workspaceId: "workspace-1" })), /userId claim/i);
  assert.throws(() => resolveRuntime(context({ userId: "user-1" })), /workspaceId claim/i);
  const noScope = context({ userId: "user-1", workspaceId: "workspace-1" });
  (noScope.auth as NonNullable<McpContext["auth"]>).scopes = [];
  assert.throws(() => resolveRuntime(noScope), /mcp scope/i);
  assert.equal(registry.activeCount, 0);
});

test("authenticated runtime resolver isolates users and workspaces using verified claims", async () => {
  const registry = new WorkspaceRuntimeRegistry({ maxActiveRuntimes: 3, createRuntime: createRuntimeFactory() });
  const resolveRuntime = createAuthenticatedRuntimeResolver(registry);

  const first = resolveRuntime(context({ userId: "user-1", workspaceId: "workspace-1" }));
  const same = resolveRuntime(context({ userId: "user-1", workspaceId: "workspace-1" }));
  const otherUser = resolveRuntime(context({ userId: "user-2", workspaceId: "workspace-1" }));
  const otherWorkspace = resolveRuntime(context({ userId: "user-1", workspaceId: "workspace-2" }));

  assert.equal(first, same);
  assert.notEqual(first, otherUser);
  assert.notEqual(first, otherWorkspace);
  assert.equal(registry.activeCount, 3);
  await registry.closeAll();
});
