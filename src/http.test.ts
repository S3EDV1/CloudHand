import assert from "node:assert/strict";
import { test } from "node:test";
import { request as httpRequest } from "node:http";
import { McpServer, OAuthError, OAuthErrorCode } from "@modelcontextprotocol/server";
import * as z from "zod";
import { createAuthenticatedMcpHandler, createNodeMcpHttpServer } from "./http.js";

const TOKEN = "test-token-that-is-long-enough-for-a-256-bit-secret-value";
const validTestVerifier = async (token: string) => {
  if (token !== TOKEN) throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid access token.");
  return {
    clientId: "mouseclick-test-user",
    scopes: ["mcp"],
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  };
};
const options = {
  verifyToken: validTestVerifier,
  allowedHost: "mcp.example.test",
  allowedOrigins: ["https://client.example.test"],
};

function createTestServer() {
  const server = new McpServer({ name: "mouseclick-test", version: "0.1.0" });
  server.registerTool("ping", {
    description: "Return a test response.",
    inputSchema: z.object({}),
  }, async () => ({ content: [{ type: "text", text: "pong" }] }));
  return server;
}

function toolCallRequest(headers = {}) {
  return new Request("https://mcp.example.test/mcp", {
    method: "POST",
    headers: {
      Host: "mcp.example.test",
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "tools/call",
      "Mcp-Name": "ping",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "ping",
        arguments: {},
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": { name: "mouseclick-test-client", version: "0.1.0" },
        },
      },
    }),
  });
}

function discoveryRequest(headers = {}) {
  return new Request("https://mcp.example.test/mcp", {
    method: "POST",
    headers: {
      Host: "mcp.example.test",
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "server/discover",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "server/discover",
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": { name: "mouseclick-test-client", version: "0.1.0" },
        },
      },
    }),
  });
}

test("remote MCP rejects requests without a bearer token", { timeout: 5000 }, async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(discoveryRequest());
    assert.equal(response.status, 401);
    assert.match(response.headers.get("www-authenticate") ?? "", /Bearer/);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects invalid bearer tokens", { timeout: 5000 }, async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(discoveryRequest({ Authorization: "Bearer wrong-token" }));
    assert.equal(response.status, 401);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects an unexpected Host header", { timeout: 5000 }, async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(discoveryRequest({
      Host: "attacker.example",
      Authorization: `Bearer ${TOKEN}`,
    }));
    assert.equal(response.status, 403);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects an Origin outside the configured allowlist", { timeout: 5000 }, async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(discoveryRequest({
      Origin: "https://attacker.example",
      Authorization: `Bearer ${TOKEN}`,
    }));
    assert.equal(response.status, 403);
  } finally {
    await handler.close();
  }
});

test("remote MCP accepts a valid token and completes modern MCP discovery", { timeout: 5000 }, async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(discoveryRequest({
      Origin: "https://client.example.test",
      Authorization: `Bearer ${TOKEN}`,
    }));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /application\/json|text\/event-stream/);
    await response.body?.cancel();
  } finally {
    await handler.close();
  }
});

test("remote MCP dispatches an authenticated tool call", { timeout: 5000 }, async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(toolCallRequest({ Authorization: `Bearer ${TOKEN}` }));
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.result.content[0].text, "pong");
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects an expired bearer token", { timeout: 5000 }, async () => {
  const handler = await createAuthenticatedMcpHandler({
    ...options,
    verifyToken: async () => ({
      clientId: "mouseclick-test-user",
      scopes: ["mcp"],
      expiresAt: Math.floor(Date.now() / 1000) - 1,
    }),
    serverFactory: createTestServer,
  });
  try {
    const response = await handler.fetch(discoveryRequest({ Authorization: `Bearer ${TOKEN}` }));
    assert.equal(response.status, 401);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects request bodies over the configured limit", { timeout: 5000 }, async () => {
  const handler = await createAuthenticatedMcpHandler({
    ...options,
    maxBodyBytes: 8,
    serverFactory: createTestServer,
  });
  try {
    const response = await handler.fetch(discoveryRequest({ Authorization: `Bearer ${TOKEN}` }));
    assert.equal(response.status, 413);
  } finally {
    await handler.close();
  }
});


test("Node HTTP adapter lists real MouseClick tools over authenticated MCP", { timeout: 5000 }, async () => {
  const names = [
    "MOUSECLICK_MCP_PUBLIC_ORIGIN",
    "MOUSECLICK_MCP_AUTH_URL",
    "CODESPACE_NAME",
    "GITHUB_REPOSITORY",
    "GITHUB_TOKEN",
    "MOUSECLICK_MCP_ALLOWED_ORIGINS",
  ];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  process.env.MOUSECLICK_MCP_PUBLIC_ORIGIN = "https://mcp.example.test";
  process.env.MOUSECLICK_MCP_AUTH_URL = "https://mouseclick.example";
  process.env.CODESPACE_NAME = "codespace-mcp-test";
  process.env.GITHUB_REPOSITORY = "mcp-token-owner/project";
  process.env.GITHUB_TOKEN = "codespaces-owner-token";
  process.env.MOUSECLICK_MCP_ALLOWED_ORIGINS = "https://client.example.test";
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "https://mouseclick.example/api/mcp/authorize");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("Authorization"), `Bearer ${TOKEN}`);
    assert.equal(headers.get("X-MouseClick-Codespaces-Token"), "codespaces-owner-token");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      codespaceName: "codespace-mcp-test",
      repository: "mcp-token-owner/project",
    });
    return new Response(JSON.stringify({
      userId: "test-user",
      accountId: "account-123456",
      scopes: ["mcp"],
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  let app: Awaited<ReturnType<typeof createNodeMcpHttpServer>> | undefined;
  try {
    app = await createNodeMcpHttpServer();
    await new Promise<void>((resolve, reject) => {
      app!.server.once("error", reject);
      app!.server.listen({ port: 0, host: "127.0.0.1" }, resolve);
    });
    const address = app.server.address();
    assert.ok(address && typeof address === "object");
    const requestBody = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": { name: "node-http-test-client", version: "0.1.0" },
        },
      },
    });
    const response = await new Promise<{ statusCode: number; body: string }>((resolve, reject) => {
      const request = httpRequest({
        hostname: "127.0.0.1",
        port: address.port,
        path: "/mcp",
        method: "POST",
        headers: {
          host: "mcp.example.test",
          origin: "https://client.example.test",
          authorization: `Bearer ${TOKEN}`,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "tools/list",
          connection: "close",
        },
      }, (incoming) => {
        let body = "";
        incoming.setEncoding("utf8");
        incoming.on("data", (chunk: string) => { body += chunk; });
        incoming.on("end", () => resolve({ statusCode: incoming.statusCode ?? 0, body }));
      });
      request.once("error", reject);
      request.end(requestBody);
    });
    assert.equal(response.statusCode, 200);
    const resultPayload = JSON.parse(response.body) as { result: { tools: Array<{ name: string }> } };
    assert.ok(resultPayload.result.tools.some((tool) => tool.name === "desktop_observe"));
  } finally {
    globalThis.fetch = originalFetch;
    if (app) await app.close();
    for (const name of names) {
      const value = previous.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});


test("remote MCP rate limit applies only after bearer authentication", { timeout: 5000 }, async () => {
  const fixedNow = Date.now();
  const handler = await createAuthenticatedMcpHandler({
    ...options,
    maxRequestsPerMinute: 1,
    now: () => fixedNow,
    serverFactory: createTestServer,
  });
  try {
    const invalid = await handler.fetch(discoveryRequest({ Authorization: "Bearer invalid-token" }));
    assert.equal(invalid.status, 401);

    const valid = await handler.fetch(discoveryRequest({ Authorization: `Bearer ${TOKEN}` }));
    assert.equal(valid.status, 200);
    await valid.body?.cancel();

    const limited = await handler.fetch(discoveryRequest({ Authorization: `Bearer ${TOKEN}` }));
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("retry-after"), "60");
  } finally {
    await handler.close();
  }
});
