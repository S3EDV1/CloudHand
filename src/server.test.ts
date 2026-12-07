import assert from "node:assert/strict";
import test from "node:test";
import { FastMCP, type McpContext } from "@prefecthq/fastmcp-ts/server";
import { WorkspaceRuntime } from "./runtime/workspace-runtime.js";
import { createMouseClickServer } from "./server.js";

test("MouseClick factory creates distinct FastMCP server and workspace runtime objects", async () => {
  const firstRuntime = new WorkspaceRuntime({ userId: "test-user", workspaceId: "first", display: ":1" });
  const secondRuntime = new WorkspaceRuntime({ userId: "test-user", workspaceId: "second", display: ":2" });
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
  const runtime = new WorkspaceRuntime({ userId: "test-user", workspaceId: "test-workspace", display: ":3" });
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

test("MCP tool calls resolve a runtime from verified request context, never tool arguments", async () => {
  const seenUsers: string[] = [];
  const runtimeA = {
    browser: { openPage: async () => "runtime-a" },
  } as unknown as WorkspaceRuntime;
  const runtimeB = {
    browser: { openPage: async () => "runtime-b" },
  } as unknown as WorkspaceRuntime;
  const server = createMouseClickServer({
    resolveRuntime: (context) => {
      const userId = String(context.auth?.claims.userId ?? "");
      seenUsers.push(userId);
      return userId === "user-a" ? runtimeA : runtimeB;
    },
  });

  const callAs = (userId: string) => server._dispatchTool(
    "browser_open",
    { url: "https://example.com/" },
    {
      auth: {
        token: "verified-test-token",
        scopes: ["mcp"],
        claims: { userId, workspaceId: "same-workspace-name" },
      },
      requestId: `request-${userId}`,
    } as unknown as McpContext,
  );

  try {
    const [first, second] = await Promise.all([callAs("user-a"), callAs("user-b")]);
    assert.match(JSON.stringify(first), /runtime-a/);
    assert.match(JSON.stringify(second), /runtime-b/);
    assert.deepEqual(seenUsers.sort(), ["user-a", "user-b"]);
  } finally {
    await server.close();
  }
});
