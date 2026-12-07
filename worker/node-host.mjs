import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { chmod, mkdir, readFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "./dist/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const MAX_BODY_BYTES = 1024 * 1024;

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function createD1CompatibleDatabase(database) {
  return {
    prepare(query) {
      const statement = database.prepare(query);
      let values = [];
      const prepared = {
        bind(...nextValues) {
          values = nextValues;
          return prepared;
        },
        async first() {
          return statement.get(...values) ?? null;
        },
        async run() {
          if (/^\s*SELECT\b/i.test(query)) {
            const results = statement.all(...values);
            return { results, success: true, meta: { changes: 0 } };
          }
          const result = statement.run(...values);
          return {
            results: [],
            success: true,
            meta: { changes: Number(result.changes) },
          };
        },
      };
      return prepared;
    },
  };
}

async function readRequestBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error("Request body too large."), { statusCode: 413 });
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function incomingHeaders(request) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || ["host", "connection", "content-length", "transfer-encoding", "cf-connecting-ip"].includes(name.toLowerCase())) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else {
      headers.set(name, value);
    }
  }
  headers.set("CF-Connecting-IP", request.socket.remoteAddress ?? "unknown");
  return headers;
}

const DASHBOARD_ASSETS = new Map([
  ["/", { file: "index.html", contentType: "text/html; charset=utf-8" }],
  ["/index.html", { file: "index.html", contentType: "text/html; charset=utf-8" }],
  ["/app.js", { file: "app.js", contentType: "text/javascript; charset=utf-8" }],
  ["/styles.css", { file: "styles.css", contentType: "text/css; charset=utf-8" }],
]);

async function serveDashboardAsset(pathname, method, response) {
  const asset = DASHBOARD_ASSETS.get(pathname);
  if (!asset || (method !== "GET" && method !== "HEAD")) return false;
  const filePath = resolve(here, "../dashboard", asset.file);
  const payload = await readFile(filePath);
  response.statusCode = 200;
  response.setHeader("Content-Type", asset.contentType);
  response.setHeader("Content-Length", payload.byteLength);
  response.setHeader("Cache-Control", "no-cache");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.end(method === "HEAD" ? undefined : payload);
  return true;
}

async function handleRequest(request, response, env) {
  try {
    const method = request.method ?? "GET";
    const url = new URL(request.url ?? "/", env.APP_BASE_URL);
    if (await serveDashboardAsset(url.pathname, method, response)) return;
    const body = method === "GET" || method === "HEAD" ? undefined : await readRequestBody(request);
    const webRequest = new Request(url, {
      method,
      headers: incomingHeaders(request),
      ...(body?.byteLength ? { body } : {}),
    });
    const webResponse = await worker.fetch(webRequest, env);
    response.statusCode = webResponse.status;
    for (const [name, value] of webResponse.headers) {
      if (name.toLowerCase() !== "set-cookie") response.setHeader(name, value);
    }
    const cookies = webResponse.headers.getSetCookie?.() ?? [];
    if (cookies.length) response.setHeader("Set-Cookie", cookies);
    const payload = method === "HEAD" ? null : Buffer.from(await webResponse.arrayBuffer());
    if (payload) response.end(payload);
    else response.end();
  } catch (error) {
    const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
    response.statusCode = statusCode;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    response.end(JSON.stringify({ error: statusCode === 413 ? "Request body too large." : "Internal server error." }));
    if (statusCode === 500) process.stderr.write("MouseClick control-plane request failed.\n");
  }
}

export async function createControlPlaneServer(options = {}) {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 24 || (major === 24 && minor < 15)) {
    throw new Error("The self-hosted SQLite control plane requires Node.js 24.15.0 or newer.");
  }
  const appBaseUrl = options.appBaseUrl ?? requiredEnv("APP_BASE_URL");
  const parsedBaseUrl = new URL(appBaseUrl);
  if ((parsedBaseUrl.protocol !== "https:" && parsedBaseUrl.hostname !== "localhost") ||
      parsedBaseUrl.pathname !== "/" || parsedBaseUrl.username || parsedBaseUrl.password ||
      parsedBaseUrl.search || parsedBaseUrl.hash) {
    throw new Error("APP_BASE_URL must be a clean HTTPS origin (localhost is allowed for development).");
  }
  const githubClientId = options.githubClientId ?? requiredEnv("GITHUB_CLIENT_ID");
  const githubClientSecret = options.githubClientSecret ?? requiredEnv("GITHUB_CLIENT_SECRET");
  const tokenEncryptionKey = options.tokenEncryptionKey ?? requiredEnv("TOKEN_ENCRYPTION_KEY");
  if (!/^[A-Za-z0-9_-]{43}$/.test(tokenEncryptionKey) ||
      Buffer.from(tokenEncryptionKey, "base64url").byteLength !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be base64url encoding of exactly 32 random bytes.");
  }

  const dbPath = resolve(options.dbPath ?? process.env.MOUSECLICK_DB_PATH ?? "./data/mouseclick.sqlite");
  await mkdir(dirname(dbPath), { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(dbPath);
  database.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  const migrationDirectory = resolve(here, "migrations");
  const migrations = (await readdir(migrationDirectory)).filter((name) => /^\d+_.*\.sql$/.test(name)).sort();
  for (const migrationName of migrations) database.exec(await readFile(resolve(migrationDirectory, migrationName), "utf8"));
  if (process.platform !== "win32") await chmod(dbPath, 0o600);

  const env = {
    DB: createD1CompatibleDatabase(database),
    GITHUB_CLIENT_ID: githubClientId,
    GITHUB_CLIENT_SECRET: githubClientSecret,
    APP_BASE_URL: appBaseUrl,
    TOKEN_ENCRYPTION_KEY: tokenEncryptionKey,
  };
  const server = createServer((request, response) => {
    void handleRequest(request, response, env);
  });
  return {
    server,
    close() {
      return new Promise((resolveClose, rejectClose) => {
        server.close((error) => {
          if (error) rejectClose(error);
          else {
            database.close();
            resolveClose();
          }
        });
      });
    },
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const app = await createControlPlaneServer();
    const host = process.env.HOST ?? "127.0.0.1";
    const port = Number(process.env.PORT ?? "8787");
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer between 1 and 65535.");
    app.server.listen(port, host, () => {
      process.stdout.write(`MouseClick control plane listening on http://${host}:${port}\n`);
    });
    const shutdown = () => app.close().then(() => process.exit(0)).catch(() => process.exit(1));
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Failed to start MouseClick control plane."}\n`);
    process.exitCode = 1;
  }
}
