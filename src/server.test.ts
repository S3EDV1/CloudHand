import assert from "node:assert/strict";
import test from "node:test";
import { FastMCP } from "@prefecthq/fastmcp-ts/server";
import { WorkspaceRuntime } from "./runtime/workspace-runtime.js";
import { createMouseClickServer } from "./server.js";

test("MouseClick factory creates distinct FastMCP server and workspace runtime objects", async () => {
  const firstRuntime = new WorkspaceRuntime({ userId: "test-user", workspaceId: "first" });
  const secondRuntime = new WorkspaceRuntime({ userId: "test-user", workspaceId: "second" });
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
  const runtime = new WorkspaceRuntime({ userId: "test-user", workspaceId: "test-workspace" });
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
