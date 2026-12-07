import assert from "node:assert/strict";
import test from "node:test";
import { createMouseClickServer } from "./server.js";

test("MouseClick server factory creates independent MCP server instances", () => {
  const first = createMouseClickServer();
  const second = createMouseClickServer();

  assert.notEqual(first, second);
  assert.equal(typeof first.connect, "function");
  assert.equal(typeof second.connect, "function");
});
