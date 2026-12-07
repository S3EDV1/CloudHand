import assert from "node:assert/strict";
import { test } from "node:test";
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { createAuthenticatedMcpHandler } from "./http.js";

const TOKEN = "test-token-that-is-long-enough-for-a-256-bit-secret-value";
const options = {
  token: TOKEN,
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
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

function initializeRequest(headers = {}) {
  return new Request("https://mcp.example.test/mcp", {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "mouseclick-test-client", version: "0.1.0" },
      },
    }),
  });
}

test("remote MCP rejects requests without a bearer token", async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(initializeRequest());
    assert.equal(response.status, 401);
    assert.match(response.headers.get("www-authenticate") ?? "", /Bearer/);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects invalid bearer tokens", async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(initializeRequest({ Authorization: "Bearer wrong-token" }));
    assert.equal(response.status, 401);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects an unexpected Host header", async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(initializeRequest({
      Host: "attacker.example",
      Authorization: `Bearer ${TOKEN}`,
    }));
    assert.equal(response.status, 403);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects an Origin outside the configured allowlist", async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(initializeRequest({
      Origin: "https://attacker.example",
      Authorization: `Bearer ${TOKEN}`,
    }));
    assert.equal(response.status, 403);
  } finally {
    await handler.close();
  }
});

test("remote MCP accepts a valid token and completes MCP initialization", async () => {
  const handler = await createAuthenticatedMcpHandler({ ...options, serverFactory: createTestServer });
  try {
    const response = await handler.fetch(initializeRequest({
      Origin: "https://client.example.test",
      Authorization: `Bearer ${TOKEN}`,
    }));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /application\/json|text\/event-stream/);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects an expired bearer token", async () => {
  const handler = await createAuthenticatedMcpHandler({
    ...options,
    expiresAt: Math.floor(Date.now() / 1000) - 1,
    serverFactory: createTestServer,
  });
  try {
    const response = await handler.fetch(initializeRequest({ Authorization: `Bearer ${TOKEN}` }));
    assert.equal(response.status, 401);
  } finally {
    await handler.close();
  }
});

test("remote MCP rejects request bodies over the configured limit", async () => {
  const handler = await createAuthenticatedMcpHandler({
    ...options,
    maxBodyBytes: 8,
    serverFactory: createTestServer,
  });
  try {
    const response = await handler.fetch(initializeRequest({ Authorization: `Bearer ${TOKEN}` }));
    assert.equal(response.status, 413);
  } finally {
    await handler.close();
  }
});
