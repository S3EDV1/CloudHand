import assert from "node:assert/strict";
import test from "node:test";
import { FastMCP, type McpContext, type TokenVerifier } from "@prefecthq/fastmcp-ts/server";
import { WorkspaceRuntimeRegistry } from "./runtime/workspace-runtime.js";
import { createAuthenticatedRuntimeResolver } from "./runtime/authenticated-runtime-resolver.js";
import { WorkspaceRuntime } from "./runtime/workspace-runtime.js";
import { createMouseClickServer } from "./server.js";

test("MouseClick factory creates distinct FastMCP server and workspace runtime objects", async () => {
  const firstRuntime = new WorkspaceRuntime({ workspaceId: "first", display: ":1" });
  const secondRuntime = new WorkspaceRuntime({ workspaceId: "second", display: ":2" });
  const first = createMouseClickServer({ runtime: firstRuntime });
  const second = createMouseClickServer({ runtime: secondRuntime });

  try {
    assert.ok(first instanceof FastMCP);
    assert.ok(second instanceof FastMCP);
    assert.notEqual(first, second);
    assert.notEqual(firstRuntime, secondRuntime);
    assert.notEqual(firstRuntime.queue, secondRuntime.queue);
    assert.equal(first.name, "mouseclick");
    assert.equal(typeof first.run, "function");
  } finally {
    await Promise.all([first.close(), second.close()]);
    await Promise.all([firstRuntime.close(), secondRuntime.close()]);
  }
});

test("FastMCP server registers the complete browser and desktop tool contract", async () => {
  const runtime = new WorkspaceRuntime({ workspaceId: "test-workspace", display: ":3" });
  const server = createMouseClickServer({ runtime });
  try {
    const registeredTools = Reflect.get(server, "_tools") as Map<string, unknown>;
    assert.deepEqual([...registeredTools.keys()].sort(), [
      "browser_click",
      "browser_close",
      "browser_discover_webmcp_tools",
      "browser_get_state",
      "browser_open",
      "browser_press_key",
      "browser_screenshot",
      "browser_type",
      "desktop_click",
      "desktop_get_size",
      "desktop_move_mouse",
      "desktop_observe",
      "desktop_press_key",
      "desktop_screenshot",
      "desktop_scroll",
      "desktop_type_text",
    ]);
  } finally {
    await server.close();
    await runtime.close();
  }
});

test("request-scoped runtime resolution cannot be configured without FastMCP authentication", () => {
  const runtime = {
    identity: { workspaceId: "workspace-1" },
  } as unknown as WorkspaceRuntime;
  assert.throws(
    () => createMouseClickServer({ resolveRuntime: () => runtime }),
    /requires FastMCP authentication/i,
  );
});

test("authenticated users get independent runtimes for the same workspace identifier", async () => {
  const registry = new WorkspaceRuntimeRegistry({
    maxActiveRuntimes: 2,
    createRuntime: (identity) => ({
      identity,
      browser: { openPage: async () => `${identity.userId}:${identity.workspaceId}` },
      get isClosed() { return false; },
      get isClosing() { return false; },
      close: async () => undefined,
    } as unknown as WorkspaceRuntime),
  });
  const resolveRuntime = createAuthenticatedRuntimeResolver(registry);
  const verifier: TokenVerifier = {
    async verify(token) {
      return { token, clientId: "test-client", scopes: ["mcp"], claims: {} };
    },
  };
  const server = createMouseClickServer({ auth: verifier, resolveRuntime });

  const callAs = (userId: string) => server._dispatchTool(
    "browser_open",
    { url: "https://example.com/" },
    {
      auth: {
        token: "verified-test-token",
        scopes: ["mcp"],
        claims: { userId, workspaceId: "same-workspace-id" },
      },
      requestId: `request-${userId}`,
    } as unknown as McpContext,
  );

  try {
    const first = await callAs("user-a");
    const second = await callAs("user-b");
    const repeated = await callAs("user-a");
    assert.match(JSON.stringify(first), /user-a:same-workspace-id/);
    assert.match(JSON.stringify(second), /user-b:same-workspace-id/);
    assert.match(JSON.stringify(repeated), /user-a:same-workspace-id/);
    assert.equal(registry.activeCount, 2);
  } finally {
    await server.close();
    await registry.closeAll();
  }
});