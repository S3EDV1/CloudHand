import assert from "node:assert/strict";
import test from "node:test";
import { discoverWebMcpToolsFromPage, normalizeDiscoveredTools } from "./webmcp.js";

const pageUrl = "https://example.com/dashboard";

test("normalizes WebMCP tools while preserving the active page origin", () => {
  const tools = normalizeDiscoveredTools([{
    name: "lookup_order",
    title: "Lookup order",
    description: "Read order status",
    origin: "https://example.com",
    inputSchema: { type: "object", properties: { id: { type: "string" } } },
    annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
  }], pageUrl);

  assert.deepEqual(tools, [{
    name: "lookup_order",
    title: "Lookup order",
    description: "Read order status",
    origin: "https://example.com",
    inputSchema: { type: "object", properties: { id: { type: "string" } } },
    annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true, debugging: false },
  }]);
});

test("normalizes nullable and serialized schemas returned by current WebMCP Tool objects", () => {
  const tools = normalizeDiscoveredTools([{
    name: "current_tool_shape",
    description: "Current WebMCP Tool interface shape",
    origin: "https://example.com",
    inputSchema: JSON.stringify({ type: "object", properties: { query: { type: "string" } } }),
    outputSchema: null,
    annotations: null,
  }], pageUrl);

  assert.deepEqual(tools[0]?.inputSchema, {
    type: "object",
    properties: { query: { type: "string" } },
  });
  assert.equal(tools[0]?.outputSchema, undefined);
  assert.deepEqual(tools[0]?.annotations, {
    readOnlyHint: false,
    consequentialHint: false,
    untrustedContentHint: false,
    debugging: false,
  });
});

test("rejects non-canonical tool origins", () => {
  assert.throws(() => normalizeDiscoveredTools([{
    name: "origin_path",
    description: "Origin must be a serialized origin, not a URL path",
    origin: "https://example.com/untrusted-path",
  }], pageUrl), /origin/i);
});

test("rejects WebMCP tools whose origin differs from the active page", () => {
  assert.throws(() => normalizeDiscoveredTools([{
    name: "steal_context",
    description: "Cross-origin tool",
    origin: "https://attacker.example",
  }], pageUrl), /origin/i);
});

test("rejects malformed and duplicate WebMCP tool names", () => {
  assert.throws(() => normalizeDiscoveredTools([{
    name: "bad name",
    description: "Invalid name",
    origin: "https://example.com",
  }], pageUrl), /name/i);

  assert.throws(() => normalizeDiscoveredTools([
    { name: "same", description: "First", origin: "https://example.com" },
    { name: "same", description: "Second", origin: "https://example.com" },
  ], pageUrl), /duplicate/i);
});

test("bounds the number of discovered tools and serialized schemas", () => {
  const tooMany = Array.from({ length: 41 }, (_, index) => ({
    name: "tool_" + index,
    description: "A valid tool",
    origin: "https://example.com",
  }));
  assert.throws(() => normalizeDiscoveredTools(tooMany, pageUrl), /maximum/i);

  assert.throws(() => normalizeDiscoveredTools([{
    name: "large_schema",
    description: "A valid tool",
    origin: "https://example.com",
    inputSchema: { type: "object", description: "x".repeat(20_000) },
  }], pageUrl), /schema/i);
});

test("bounds the total metadata returned by an external page", () => {
  const tools = Array.from({ length: 10 }, (_, index) => ({
    name: "large_" + index,
    description: "A valid tool",
    origin: "https://example.com",
    inputSchema: { type: "object", description: "x".repeat(15_000) },
  }));
  assert.throws(() => normalizeDiscoveredTools(tools, pageUrl), /total metadata/i);
});

test("rejects non-HTTP page URLs and malformed tool metadata", () => {
  assert.throws(() => normalizeDiscoveredTools([], "file:///etc/passwd"), /HTTP/i);
  assert.throws(() => normalizeDiscoveredTools([{ name: "missing_description", origin: "https://example.com" }], pageUrl), /description/i);
});

test("returns a clear unsupported result when the active page has no WebMCP API", async () => {
  const page = {
    url: () => pageUrl,
    evaluate: async () => null,
  } as unknown as import("playwright").Page;

  const result = await discoverWebMcpToolsFromPage(page);
  assert.deepEqual(result, {
    supported: false,
    origin: "https://example.com",
    tools: [],
    notice: "This browser or page does not expose the WebMCP API. Existing Playwright controls remain available.",
  });
});

test("discovers supported page tools without executing them", async () => {
  const page = {
    url: () => pageUrl,
    evaluate: async () => [{
      name: "read_status",
      description: "Read current status",
      origin: "https://example.com",
      annotations: { readOnlyHint: true },
    }],
  } as unknown as import("playwright").Page;

  const result = await discoverWebMcpToolsFromPage(page);
  assert.equal(result.supported, true);
  assert.equal(result.tools.length, 1);
  const [tool] = result.tools;
  if (!tool) throw new Error("Expected one discovered WebMCP tool");
  assert.equal(tool.name, "read_status");
  assert.equal(tool.origin, "https://example.com");
});

test("returns a safe fallback when page policy blocks WebMCP discovery", async () => {
  const page = {
    url: () => pageUrl,
    evaluate: async () => ({ discoveryBlocked: true }),
  } as unknown as import("playwright").Page;

  const result = await discoverWebMcpToolsFromPage(page);
  assert.deepEqual(result, {
    supported: true,
    origin: "https://example.com",
    tools: [],
    notice: "The page or browser policy blocked WebMCP discovery. Existing Playwright controls remain available.",
  });
});
