import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { FastMCP, type TokenVerifier } from "@prefecthq/fastmcp-ts/server";
import { WorkspaceRuntime } from "./runtime/workspace-runtime.js";
import * as z from "zod";
import test from "node:test";
import { createAuthenticatedMcpHandler, createNodeMcpHttpServer } from "./http.js";

const TOKEN = Buffer.alloc(32, 7).toString("base64url");
const NOW = Date.now();
const options = {
  token: TOKEN,
  expiresAt: Math.floor(NOW / 1000) + 3600,
  allowedHost: "mcp.example.test",
  allowedOrigins: ["https://client.example.test"],
  now: () => NOW,
};

function createTestServer(verifier: TokenVerifier): FastMCP {
  const server = new FastMCP({
    name: "mouseclick-test",
    version: "0.1.0",
    auth: verifier,
    http: { cors: false },
  });
  server.tool(
    {
      name: "ping",
      description: "Return a test response.",
      input: z.object({}),
    },
    () => "pong",
  );
  return server;
}

function discoveryRequest(headers: Record<string, string> = {}, body?: string): Request {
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
    body: body ?? JSON.stringify({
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

test("runtime resolver requires trusted user and workspace claims", async () => {
  await assert.rejects(
    createAuthenticatedMcpHandler({
      ...options,
      runtimeResolver: () => { throw new Error("not called"); },
      closeRuntime: async () => undefined,
    }),
    /trusted tokenClaims with userId and workspaceId/i,
  );
});

test("HTTP token verifier carries configured trusted identity claims", async () => {
  const runtime = new WorkspaceRuntime({ userId: "user-1", workspaceId: "workspace-1", display: ":15" });
  let verified: ReturnType<TokenVerifier["verify"]> | undefined;
  let registryClosed = false;
  const handler = await createAuthenticatedMcpHandler({
    ...options,
    tokenClaims: { userId: "user-1", workspaceId: "workspace-1" },
    runtime,
    runtimeResolver: () => runtime,
    closeRuntime: async () => { registryClosed = true; },
    serverFactory: (verifier) => {
      verified = verifier.verify(TOKEN);
      return createTestServer(verifier);
    },
  });

  try {
    assert.ok(verified);
    const token = await verified;
    assert.deepEqual(token.claims, { userId: "user-1", workspaceId: "workspace-1" });
  } finally {
    await handler.close();
  }
  assert.equal(runtime.isClosed, true);
  assert.equal(registryClosed, true);
});

test("FastMCP remote endpoint rejects requests without a bearer token", async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(discoveryRequest());
    assert.equal(response.status, 401);
    assert.match(response.headers.get("www-authenticate") ?? "", /Bearer/);
  } finally {
    await handler.close();
  }
});

test("FastMCP remote endpoint rejects invalid bearer tokens", async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(discoveryRequest({ Authorization: "Bearer invalid-token" }));
    assert.equal(response.status, 401);
  } finally {
    await handler.close();
  }
});

test("FastMCP remote endpoint rejects an unexpected Host header", async () => {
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

test("FastMCP remote endpoint rejects an Origin outside the configured allowlist", async () => {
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

test("FastMCP remote endpoint accepts a valid token and completes MCP discovery", async () => {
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

test("FastMCP remote endpoint rejects an expired bearer token", async () => {
  const handler = await createAuthenticatedMcpHandler({
    ...options,
    expiresAt: Math.floor(NOW / 1000) - 1,
    serverFactory: createTestServer,
  });
  try {
    const response = await handler.fetch(discoveryRequest({ Authorization: `Bearer ${TOKEN}` }));
    assert.equal(response.status, 401);
  } finally {
    await handler.close();
  }
});

test("FastMCP remote endpoint rejects request bodies over the configured limit", async () => {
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

test("FastMCP rate limit applies only after bearer authentication", async () => {
  const handler = await createAuthenticatedMcpHandler({
    ...options,
    maxRequestsPerMinute: 1,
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
    assert.ok(Number(limited.headers.get("retry-after")) >= 1);
  } finally {
    await handler.close();
  }
});

test("Node HTTP adapter forwards an authenticated FastMCP discovery request", async () => {
  const names = [
    "MOUSECLICK_MCP_PUBLIC_ORIGIN",
    "MOUSECLICK_MCP_TOKEN",
    "MOUSECLICK_MCP_TOKEN_EXPIRES_AT",
    "MOUSECLICK_MCP_ALLOWED_ORIGINS",
  ];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  process.env.MOUSECLICK_MCP_PUBLIC_ORIGIN = "https://mcp.example.test";
  process.env.MOUSECLICK_MCP_TOKEN = TOKEN;
  process.env.MOUSECLICK_MCP_TOKEN_EXPIRES_AT = String(Math.floor(Date.now() / 1000) + 3600);
  process.env.MOUSECLICK_MCP_ALLOWED_ORIGINS = "https://client.example.test";

  let app: Awaited<ReturnType<typeof createNodeMcpHttpServer>> | undefined;
  try {
    app = await createNodeMcpHttpServer();
    await new Promise<void>((resolve, reject) => {
      app!.server.once("error", reject);
      app!.server.listen({ port: 0, host: "127.0.0.1" }, resolve);
    });
    const address = app.server.address();
    assert.ok(address && typeof address === "object");

    const payload = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "server/discover",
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
          "mcp-method": "server/discover",
          connection: "close",
        },
      }, (incoming) => {
        let body = "";
        incoming.setEncoding("utf8");
        incoming.on("data", (chunk: string) => { body += chunk; });
        incoming.on("end", () => resolve({ statusCode: incoming.statusCode ?? 0, body }));
      });
      request.once("error", reject);
      request.end(payload);
    });
    assert.equal(response.statusCode, 200);
    assert.ok(response.body.length > 0);
  } finally {
    if (app) await app.close();
    for (const name of names) {
      const value = previous.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
