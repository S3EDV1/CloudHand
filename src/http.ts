import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createMcpHandler,
  OAuthError,
  OAuthErrorCode,
  requireBearerAuth,
  type McpServer,
  type OAuthTokenVerifier,
} from "@modelcontextprotocol/server";
import { createMouseClickServer } from "./server.js";

const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;
const DEFAULT_REQUESTS_PER_MINUTE = 120;
const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

export interface AuthenticatedMcpHandlerOptions {
  verifyToken: (token: string) => Promise<{
    clientId: string;
    scopes: string[];
    expiresAt: number;
  }>;
  allowedHost: string;
  allowedOrigins?: string[];
  maxBodyBytes?: number;
  maxRequestsPerMinute?: number;
  now?: () => number;
  serverFactory?: () => McpServer;
}

export interface AuthenticatedMcpHandler {
  fetch(request: Request): Promise<Response>;
  close(): Promise<void>;
}

async function createBoundedRequest(request: Request, limit: number): Promise<Request | null> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > limit) {
    await request.body?.cancel();
    return null;
  }
  if (!request.body) return request;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body,
    signal: request.signal,
  });
}

export async function createAuthenticatedMcpHandler(
  options: AuthenticatedMcpHandlerOptions,
): Promise<AuthenticatedMcpHandler> {
  if (!options.allowedHost.trim()) throw new Error("MOUSECLICK_MCP_PUBLIC_ORIGIN must include a host.");

  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const requestsPerMinute = options.maxRequestsPerMinute ?? DEFAULT_REQUESTS_PER_MINUTE;
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1) throw new Error("maxBodyBytes must be a positive integer.");
  if (!Number.isSafeInteger(requestsPerMinute) || requestsPerMinute < 1) throw new Error("maxRequestsPerMinute must be a positive integer.");

  const now = options.now ?? Date.now;
  const verifier: OAuthTokenVerifier = {
    async verifyAccessToken(token) {
      const verified = await options.verifyToken(token);
      if (!verified.clientId || !verified.scopes.includes("mcp") ||
          !Number.isSafeInteger(verified.expiresAt) || verified.expiresAt <= Math.floor(now() / 1000)) {
        throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid access token.");
      }
      return { token, ...verified };
    },
  };
  const authenticate = requireBearerAuth({ verifier, requiredScopes: ["mcp"] });
  const handler = createMcpHandler(options.serverFactory ?? createMouseClickServer);
  let windowStart = Math.floor(now() / 60_000);
  let requestCount = 0;

  return {
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname !== "/mcp") return new Response("Not found.", { status: 404 });
      if (!["GET", "POST", "DELETE"].includes(request.method)) {
        return new Response("Method not allowed.", { status: 405, headers: { Allow: "GET, POST, DELETE" } });
      }

      const requestHost = request.headers.get("host");
      const host = (requestHost === null ? url.host : requestHost).toLowerCase();
      if (!host || host !== options.allowedHost.toLowerCase() ||
          url.host.toLowerCase() !== options.allowedHost.toLowerCase()) {
        return new Response("Forbidden host.", { status: 403 });
      }
      const origin = request.headers.get("origin");
      if (origin && !(options.allowedOrigins ?? []).includes(origin)) {
        return new Response("Forbidden origin.", { status: 403 });
      }

      const authInfo = await authenticate(request);
      if (authInfo instanceof Response) return authInfo;

      const currentWindow = Math.floor(now() / 60_000);
      if (currentWindow !== windowStart) {
        windowStart = currentWindow;
        requestCount = 0;
      }
      requestCount += 1;
      if (requestCount > requestsPerMinute) {
        return new Response("Too many requests.", {
          status: 429,
          headers: { "Cache-Control": "no-store", "Retry-After": "60" },
        });
      }
      const boundedRequest = request.method === "POST"
        ? await createBoundedRequest(request, maxBodyBytes)
        : request;
      if (!boundedRequest) {
        return new Response("Request body too large.", { status: 413 });
      }
      return handler.fetch(boundedRequest, { authInfo });
    },
    close() {
      return handler.close();
    },
  };
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function readNodeBody(request: IncomingMessage, limit: number): Promise<Buffer | undefined> {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > limit) throw Object.assign(new Error("Request body too large."), { statusCode: 413 });
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function toWebHeaders(request: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || HOP_BY_HOP_HEADERS.has(name.toLowerCase())) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else {
      headers.set(name, value);
    }
  }
  return headers;
}

async function writeWebResponse(response: Response, nodeResponse: ServerResponse): Promise<void> {
  nodeResponse.statusCode = response.status;
  for (const [name, value] of response.headers) nodeResponse.setHeader(name, value);
  if (!response.body) {
    nodeResponse.end();
    return;
  }
  await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), nodeResponse);
}

export async function createNodeMcpHttpServer() {
  const publicOrigin = requiredEnv("MOUSECLICK_MCP_PUBLIC_ORIGIN");
  const parsedOrigin = new URL(publicOrigin);
  if ((parsedOrigin.protocol !== "https:" && parsedOrigin.hostname !== "localhost") ||
      parsedOrigin.pathname !== "/" || parsedOrigin.username || parsedOrigin.password ||
      parsedOrigin.search || parsedOrigin.hash) {
    throw new Error("MOUSECLICK_MCP_PUBLIC_ORIGIN must be a clean HTTPS origin (localhost is allowed for development).");
  }

  const authOrigin = requiredEnv("MOUSECLICK_MCP_AUTH_URL");
  const parsedAuthOrigin = new URL(authOrigin);
  if ((parsedAuthOrigin.protocol !== "https:" && parsedAuthOrigin.hostname !== "localhost") ||
      parsedAuthOrigin.pathname !== "/" || parsedAuthOrigin.username || parsedAuthOrigin.password ||
      parsedAuthOrigin.search || parsedAuthOrigin.hash) {
    throw new Error("MOUSECLICK_MCP_AUTH_URL must be a clean HTTPS origin (localhost is allowed for development).");
  }
  const codespaceName = requiredEnv("CODESPACE_NAME");
  const repository = requiredEnv("GITHUB_REPOSITORY");
  const codespacesToken = requiredEnv("GITHUB_TOKEN");
  if (!/^[A-Za-z0-9-]{1,64}$/.test(codespaceName) ||
      !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ||
      codespacesToken.length < 20 || codespacesToken.length > 8192) {
    throw new Error("Codespaces identity environment is invalid.");
  }
  const authorizeUrl = new URL("/api/mcp/authorize", parsedAuthOrigin);
  const verifyToken = async (token: string) => {
    let response: Response;
    try {
      response = await fetch(authorizeUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-MouseClick-Codespaces-Token": codespacesToken,
        },
        body: JSON.stringify({ codespaceName, repository }),
        cache: "no-store",
      });
    } catch {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "MouseClick authorization service is unavailable.");
    }
    const payload = await response.json().catch(() => null) as {
      userId?: unknown; accountId?: unknown; scopes?: unknown; expiresAt?: unknown;
    } | null;
    if (!response.ok || !payload || typeof payload.userId !== "string" ||
        typeof payload.accountId !== "string" || !Array.isArray(payload.scopes) ||
        !payload.scopes.every((scope) => typeof scope === "string") ||
        !Number.isSafeInteger(payload.expiresAt)) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid or revoked MouseClick MCP token.");
    }
    return {
      clientId: `${payload.userId}:${payload.accountId}`,
      scopes: payload.scopes as string[],
      expiresAt: payload.expiresAt as number,
    };
  };
  const allowedOrigins = (process.env.MOUSECLICK_MCP_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const maxBodyBytes = DEFAULT_MAX_BODY_BYTES;
  const handler = await createAuthenticatedMcpHandler({
    verifyToken,
    allowedHost: parsedOrigin.host,
    allowedOrigins,
    maxBodyBytes,
  });

  const server = createServer((request, response) => {
    void (async () => {
      try {
        const body = await readNodeBody(request, maxBodyBytes);
        const headers = toWebHeaders(request);
        const incomingHost = request.headers.host ?? "";
        headers.set("host", incomingHost);
        const webRequest = new Request(new URL(request.url ?? "/", publicOrigin), {
          method: request.method ?? "GET",
          headers,
          ...(body?.byteLength ? { body: body.toString("utf8") } : {}),
        });
        await writeWebResponse(await handler.fetch(webRequest), response);
      } catch (error) {
        if (response.destroyed || response.writableEnded) return;
        if (response.headersSent) {
          response.destroy(error instanceof Error ? error : undefined);
          return;
        }
        const statusCode = Number.isInteger((error as { statusCode?: number }).statusCode)
          ? (error as { statusCode: number }).statusCode
          : 500;
        response.statusCode = statusCode;
        response.setHeader("Content-Type", "application/json; charset=utf-8");
        response.setHeader("Cache-Control", "no-store");
        response.end(JSON.stringify({
          error: statusCode === 413 ? "Request body too large." : "Internal server error.",
        }));
        if (statusCode === 500) process.stderr.write("MouseClick remote MCP request failed.\\n");
      }
    })();
  });

  return {
    server,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      await handler.close();
    },
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const app = await createNodeMcpHttpServer();
    const host = process.env.HOST ?? "127.0.0.1";
    const port = Number(process.env.PORT ?? "8788");
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("PORT must be an integer between 1 and 65535.");
    }
    app.server.listen(port, host, () => {
      process.stdout.write(`MouseClick authenticated MCP listening on ${host}:${port}\n`);
    });
    const shutdown = () => app.close().then(() => process.exit(0)).catch(() => process.exit(1));
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Failed to start MouseClick remote MCP."}\n`);
    process.exitCode = 1;
  }
}
