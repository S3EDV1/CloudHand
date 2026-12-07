import assert from "node:assert/strict";
import test from "node:test";
import { FastMCP } from "@prefecthq/fastmcp-ts/server";
import { createMouseClickServer } from "./server.js";

test("MouseClick factory creates distinct FastMCP server objects", () => {
  const first = createMouseClickServer();
  const second = createMouseClickServer();

  assert.ok(first instanceof FastMCP);
  assert.ok(second instanceof FastMCP);
  assert.notEqual(first, second);
  assert.equal(first.name, "mouseclick");
  assert.equal(typeof first.run, "function");
});

test("FastMCP server registers the complete existing browser and desktop tool contract", () => {
  const server = createMouseClickServer();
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
});
