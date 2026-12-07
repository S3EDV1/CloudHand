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

test("viewer members can read a workspace but cannot control it", async () => {
  let sharedRuntimeClosed = false;
  const sharedRuntime = {
    identity: { workspaceId: "role-workspace" },
    browser: {
      readPageState: async () => ({ url: "https://example.com/", title: "Workspace" }),
      openPage: async (url: string) => url,
    },
    get isClosed() { return sharedRuntimeClosed; },
    get isClosing() { return false; },
    close: async () => { sharedRuntimeClosed = true; },
  } as unknown as WorkspaceRuntime;
  const registry = new WorkspaceRuntimeRegistry({ createRuntime: () => sharedRuntime });
  const roles = new Map([["viewer-1", "viewer"], ["editor-1", "editor"]]);
  const resolveRuntime = createAuthenticatedRuntimeResolver(
    registry,
    async (_context, userId, workspaceId, permission) => {
      const role = roles.get(userId);
      if (workspaceId !== "role-workspace" || !role) return false;
      return permission === "read" || role === "editor";
    },
  );
  const verifier: TokenVerifier = {
    async verify(token) {
      return { token, clientId: "test-client", scopes: ["mcp"], claims: {} };
    },
  };
  const server = createMouseClickServer({ auth: verifier, resolveRuntime });

  const callAs = (userId: string, toolName: string, args: Record<string, unknown>) =>
    server._dispatchTool(toolName, args, {
      auth: {
        token: "verified-test-token",
        scopes: ["mcp"],
        claims: { userId, workspaceId: "role-workspace" },
      },
      requestId: `request-${userId}-${toolName}`,
    } as unknown as McpContext);

  try {
    const read = await callAs("viewer-1", "browser_get_state", {});
    assert.match(JSON.stringify(read), /Workspace/);
    await assert.rejects(
      callAs("viewer-1", "browser_open", { url: "https://example.com/" }),
      /not authorized for this workspace/i,
    );
    const edit = await callAs("editor-1", "browser_open", { url: "https://example.com/" });
    assert.match(JSON.stringify(edit), /https:\/\/example.com/);
  } finally {
    await server.close();
    await registry.closeAll();
  }
});

test("MCP tool calls resolve one shared workspace runtime for authorized members", async () => {
  const seenUsers: string[] = [];
  let sharedRuntimeClosed = false;
  const sharedRuntime = {
    identity: { workspaceId: "shared-workspace" },
    browser: { openPage: async () => "shared-workspace-runtime" },
    get isClosed() { return sharedRuntimeClosed; },
    get isClosing() { return false; },
    close: async () => { sharedRuntimeClosed = true; },
  } as unknown as WorkspaceRuntime;
  const registry = new WorkspaceRuntimeRegistry({
    createRuntime: () => sharedRuntime,
  });
  const authorizedUsers = new Set(["user-a", "user-b"]);
  const resolveRuntime = createAuthenticatedRuntimeResolver(
    registry,
    async (_context, userId, workspaceId) => {
      seenUsers.push(userId);
      return workspaceId === "shared-workspace" && authorizedUsers.has(userId);
    },
  );
  const verifier: TokenVerifier = {
    async verify(token) {
      return {
        token,
        clientId: "test-client",
        scopes: ["mcp"],
        claims: {},
      };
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
        claims: { userId, workspaceId: "shared-workspace" },
      },
      requestId: `request-${userId}`,
    } as unknown as McpContext,
  );

  try {
    const [first, second] = await Promise.all([callAs("user-a"), callAs("user-b")]);
    assert.match(JSON.stringify(first), /shared-workspace-runtime/);
    assert.match(JSON.stringify(second), /shared-workspace-runtime/);
    assert.deepEqual(seenUsers.sort(), ["user-a", "user-b"]);

    authorizedUsers.delete("user-a");
    await assert.rejects(callAs("user-a"), /not authorized/i);
    assert.equal(registry.get({ workspaceId: "shared-workspace" }), sharedRuntime);
  } finally {
    await server.close();
    await registry.closeAll();
  }
});
