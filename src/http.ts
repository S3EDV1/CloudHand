import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FastMCP, type McpContext, type TokenVerifier } from "@prefecthq/fastmcp-ts/server";
import { createMouseClickServer } from "./server.js";
import { WorkspaceRuntime } from "./runtime/workspace-runtime.js";
import type { WorkspacePermission } from "./runtime/authenticated-runtime-resolver.js";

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
  token: string;
  expiresAt: number;
  allowedHost: string;
  allowedOrigins?: string[];
  maxBodyBytes?: number;
  maxRequestsPerMinute?: number;
  now?: () => number;
  runtime?: WorkspaceRuntime;
  runtimeResolver?: (context: McpContext, permission: WorkspacePermission) => WorkspaceRuntime | Promise<WorkspaceRuntime>;
  tokenClaims?: Record<string, unknown>;
  closeRuntime?: () => Promise<void>;
  serverFactory?: (verifier: TokenVerifier, runtime: WorkspaceRuntime, runtimeResolver?: (context: McpContext, permission: WorkspacePermission) => WorkspaceRuntime | Promise<WorkspaceRuntime>) => FastMCP;
}

export interface AuthenticatedMcpHandler {
  fetch(request: Request): Promise<Response>;
  close(): Promise<void>;
}

function constantTimeTokenMatch(expected: string, actual: string): boolean {
  const expectedBytes = Buffer.from(expected);
  const actualBytes = Buffer.from(actual);
  return expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes);
}

function bearerToken(request: Request): string | undefined {
  const header = request.headers.get("authorization");
  const match = header?.match(/^Bearer ([A-Za-z0-9_-]+)$/i);
  return match?.[1];
}

async function createBoundedRequest(request: Request, limit: number): Promise<Request | null> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) throw Object.assign(new Error("Invalid Content-Length."), { statusCode: 400 });
    if (Number(contentLength) > limit) {
      await request.body?.cancel();
      return null;
    }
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
    ...(size > 0 ? { body } : {}),
    signal: request.signal,
  });
}

export async function createAuthenticatedMcpHandler(
  options: AuthenticatedMcpHandlerOptions,
): Promise<AuthenticatedMcpHandler> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(options.token) ||
      Buffer.from(options.token, "base64url").byteLength !== 32) {
    throw new Error("MOUSECLICK_MCP_TOKEN must be base64url encoding of exactly 32 random bytes.");
  }
  if (!Number.isSafeInteger(options.expiresAt) || options.expiresAt <= 0) {
    throw new Error("MOUSECLICK_MCP_TOKEN_EXPIRES_AT must be a Unix timestamp in seconds.");
  }
  if (!options.allowedHost.trim()) throw new Error("MOUSECLICK_MCP_PUBLIC_ORIGIN must include a host.");

  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const requestsPerMinute = options.maxRequestsPerMinute ?? DEFAULT_REQUESTS_PER_MINUTE;
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1) throw new Error("maxBodyBytes must be a positive integer.");
  if (!Number.isSafeInteger(requestsPerMinute) || requestsPerMinute < 1) throw new Error("maxRequestsPerMinute must be a positive integer.");

  const now = options.now ?? Date.now;
  const verifier: TokenVerifier = {
    async verify(token) {
      const currentTime = Math.floor(now() / 1000);
      if (!constantTimeTokenMatch(options.token, token) || currentTime >= options.expiresAt) {
        throw new Error("Invalid or expired MouseClick MCP token.");
      }
      return {
        token,
        clientId: "mouseclick-single-workspace",
        scopes: ["mcp"],
        expiresAt: options.expiresAt,
        claims: { ...verifiedClaims },
      };
    },
  };
  if (options.runtimeResolver && !options.closeRuntime) {
    throw new Error("A runtimeResolver requires a closeRuntime callback.");
  }
  if (options.runtimeResolver) {
    const userId = options.tokenClaims?.userId;
    const workspaceId = options.tokenClaims?.workspaceId;
    if (typeof userId !== "string" || !userId.trim() ||
        typeof workspaceId !== "string" || !workspaceId.trim()) {
      throw new Error("A runtimeResolver requires trusted tokenClaims with userId and workspaceId.");
    }
  }
  const verifiedClaims = {
    ...(options.tokenClaims ?? {}),
    ...(!options.tokenClaims?.workspaceId ? { workspaceId: "single-workspace-preview" } : {}),
  };
  const claimWorkspaceId = verifiedClaims.workspaceId;
  if (typeof claimWorkspaceId !== "string" || !claimWorkspaceId.trim()) {
    throw new Error("Verified MCP token claims must include a non-empty workspaceId.");
  }
  const runtimeWorkspaceId = claimWorkspaceId;
  if (options.runtime && options.runtime.identity.workspaceId !== runtimeWorkspaceId) {
    throw new Error("Provided workspace runtime does not match the verified token workspaceId.");
  }
  const runtime = options.runtime ?? new WorkspaceRuntime({
    workspaceId: runtimeWorkspaceId,
    display: () => process.env.DISPLAY,
  });
  const server = options.serverFactory?.(verifier, runtime, options.runtimeResolver) ?? createMouseClickServer({
    auth: verifier,
    runtime,
    ...(options.runtimeResolver ? { resolveRuntime: options.runtimeResolver } : {}),
  });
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

      const token = bearerToken(request);
      if (!token) {
        return new Response("Authentication required.", {
          status: 401,
          headers: { "WWW-Authenticate": "Bearer", "Cache-Control": "no-store" },
        });
      }
      try {
        await verifier.verify(token);
      } catch {
        return new Response("Invalid or expired bearer token.", {
          status: 401,
          headers: { "WWW-Authenticate": "Bearer", "Cache-Control": "no-store" },
        });
      }

      const currentWindow = Math.floor(now() / 60_000);
      if (currentWindow !== windowStart) {
        windowStart = currentWindow;
        requestCount = 0;
      }
      requestCount += 1;
      if (requestCount > requestsPerMinute) {
        const retryAfter = Math.max(1, 60 - Math.floor((now() % 60_000) / 1000));
        return new Response("Too many requests.", {
          status: 429,
          headers: { "Cache-Control": "no-store", "Retry-After": String(retryAfter) },
        });
      }

      const boundedRequest = request.method === "POST"
        ? await createBoundedRequest(request, maxBodyBytes)
        : request;
      if (!boundedRequest) {
        return new Response("Request body too large.", {
          status: 413,
          headers: { "Cache-Control": "no-store" },
        });
      }
      return server.fetch(boundedRequest);
    },
    async close() {
      try {
        await server.close();
      } finally {
        try {
          await runtime.close();
        } finally {
          await options.closeRuntime?.();
        }
      }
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
  const declaredLength = request.headers["content-length"];
  if (declaredLength !== undefined) {
    if (!/^\d+$/.test(declaredLength)) throw Object.assign(new Error("Invalid Content-Length."), { statusCode: 400 });
    if (Number(declaredLength) > limit) throw Object.assign(new Error("Request body too large."), { statusCode: 413 });
  }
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
  await pipeline(
    Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
    nodeResponse,
  );
}

export async function createNodeMcpHttpServer() {
  const publicOrigin = requiredEnv("MOUSECLICK_MCP_PUBLIC_ORIGIN");
  const parsedOrigin = new URL(publicOrigin);
  if ((parsedOrigin.protocol !== "https:" && parsedOrigin.hostname !== "localhost") ||
      parsedOrigin.pathname !== "/" || parsedOrigin.username || parsedOrigin.password ||
      parsedOrigin.search || parsedOrigin.hash) {
    throw new Error("MOUSECLICK_MCP_PUBLIC_ORIGIN must be a clean HTTPS origin (localhost is allowed for development).");
  }

  const allowedOrigins = (process.env.MOUSECLICK_MCP_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  for (const origin of allowedOrigins) {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || parsed.username || parsed.password || parsed.pathname !== "/" ||
        parsed.search || parsed.hash) {
      throw new Error("MOUSECLICK_MCP_ALLOWED_ORIGINS must contain exact origins only.");
    }
  }

  const handler = await createAuthenticatedMcpHandler({
    token: requiredEnv("MOUSECLICK_MCP_TOKEN"),
    expiresAt: Number(requiredEnv("MOUSECLICK_MCP_TOKEN_EXPIRES_AT")),
    allowedHost: parsedOrigin.host,
    allowedOrigins,
  });

  const server = createServer((request, response) => {
    void (async () => {
      try {
        const body = await readNodeBody(request, DEFAULT_MAX_BODY_BYTES);
        const headers = toWebHeaders(request);
        headers.set("host", request.headers.host ?? "");
        const webRequest = new Request(new URL(request.url ?? "/", parsedOrigin.origin), {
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
          error: statusCode === 413 ? "Request body too large." :
            statusCode === 400 ? "Invalid request." : "Internal server error.",
        }));
        if (statusCode === 500) process.stderr.write("MouseClick remote MCP request failed.\n");
      }
    })();
  });

  return {
    server,
    async close() {
      try {
        if (server.listening) {
          await new Promise<void>((resolveClose, reject) => {
            server.close((error) => error ? reject(error) : resolveClose());
          });
        }
      } finally {
        await handler.close();
      }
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
      process.stdout.write(`MouseClick authenticated FastMCP listening on ${host}:${port}\n`);
    });
    const shutdown = () => app.close().then(() => process.exit(0)).catch(() => process.exit(1));
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Failed to start MouseClick remote MCP."}\n`);
    process.exitCode = 1;
  }
}
