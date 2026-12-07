import OAuthProvider, {
  AuthorizationError,
  insufficientScope,
  type ConsentDescription,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import { getMcpAccess } from "./mcp-auth.js";
import { consumeConsentBinding, discardConsentBinding, recordConsentBinding } from "./consent-binding.js";
import legacyWorker, {
  currentUser,
  decryptSecret,
  enforceRateLimit,
  githubApi,
  recordAudit,
  refreshGitHubAccountToken,
  type Env as ControlPlaneEnv,
} from "./index.js";

interface StoredAccountToken {
  access_token_ciphertext: string;
  refresh_token_ciphertext: string | null;
  access_expires_at: number | null;
  refresh_expires_at: number | null;
}
interface McpEnv extends ControlPlaneEnv {
  OAUTH_KV: unknown;
  MCP_ISSUER_URL: string;
  MCP_RESOURCE_URL: string;
  OAUTH_PROVIDER?: OAuthHelpers;
}
interface OAuthProps { userId: string; }
interface AuthContext {
  props?: unknown;
  auth?: { scope?: string[] };
}

function result(value: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    ...(isError ? { isError: true } : {}),
  };
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => "&#" + char.charCodeAt(0) + ";");
}
function consentPage(details: ConsentDescription, handle: string): string {
  const clientName = escapeHtml(details.clientName);
  const clientDomain = details.clientDomain
    ? "Published by <strong>" + escapeHtml(details.clientDomain) + "</strong>."
    : "This app registered itself; its name is not verified.";
  const scopes = details.scope.map((scope) =>
    '<label><input type="checkbox" name="scope" value="' + escapeHtml(scope) + '" checked> ' + escapeHtml(scope) + "</label>",
  ).join("<br>");
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Authorize MouseClick</title></head><body><main>' +
    "<h1>Allow " + clientName + " to access MouseClick?</h1>" +
    "<p>" + clientDomain + " Access tokens will be sent to <strong>" + escapeHtml(details.redirectHost) + "</strong>.</p>" +
    (details.redirectIsLoopback ? "<p><strong>This sends access to an app on your computer.</strong> Continue only if you just started signing in from it.</p>" : "") +
    '<form method="post"><input type="hidden" name="handle" value="' + escapeHtml(handle) + '">' +
    "<fieldset><legend>Permissions</legend>" + scopes + "</fieldset>" +
    '<p><button name="decision" value="approve">Allow</button> <button name="decision" value="deny">Deny</button></p></form></main></body></html>';
}

async function authorize(request: Request, env: McpEnv): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  if (!oauth) return new Response("OAuth provider is unavailable.", { status: 503 });
  const userId = await currentUser(request, env);
  if (!userId) {
    const loginUrl = new URL("/auth/github/start", env.APP_BASE_URL).toString();
    return new Response(
      '<!doctype html><meta charset="utf-8"><title>Sign in required</title><h1>Sign in to MouseClick first</h1><p><a href="' +
        escapeHtml(loginUrl) + '">Continue with GitHub</a>, then reconnect your MCP client.</p>',
      { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    );
  }

  try {
    if (request.method === "GET") {
      const authRequest = await oauth.parseAuthRequest(request);
      const details = await oauth.describeConsent(authRequest);
      const consent = await oauth.beginConsent(authRequest);
      await recordConsentBinding(env.DB, consent.handle, userId, Math.floor(Date.now() / 1000));
      consent.headers.set("Content-Type", "text/html; charset=utf-8");
      consent.headers.set("Cache-Control", "no-store");
      return new Response(consentPage(details, consent.handle), { headers: consent.headers });
    }
    if (request.method === "POST") {
      const form = await request.formData();
      const handle = String(form.get("handle") ?? "");
      const boundToInitiatingUser = await consumeConsentBinding(
        env.DB,
        handle,
        userId,
        Math.floor(Date.now() / 1000),
      );
      if (!boundToInitiatingUser) {
        await discardConsentBinding(env.DB, handle);
        return new Response("Consent expired or the signed-in account changed. Restart authorization.", {
          status: 401,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(request, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      }
      const approved = await oauth.approveConsent(request, handle, {
        scope: form.getAll("scope").map(String),
      });
      const completed = await oauth.completeAuthorization({
        request: approved.request,
        userId,
        metadata: {},
        scope: approved.request.scope,
        props: { userId } satisfies OAuthProps,
      });
      approved.headers.set("Location", completed.redirectTo);
      approved.headers.set("Cache-Control", "no-store");
      return new Response(null, { status: 302, headers: approved.headers });
    }
    return new Response("Method not allowed.", { status: 405, headers: { Allow: "GET, POST" } });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
      return new Response(error.description, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    return new Response("OAuth authorization failed.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

async function accountToken(env: McpEnv, userId: string, accountId: string): Promise<string | { error: string }> {
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(accountId)) return { error: "Invalid GitHub account ID." };
  const account = await env.DB.prepare(
    "SELECT access_token_ciphertext, refresh_token_ciphertext, access_expires_at, refresh_expires_at FROM github_accounts WHERE id = ? AND user_id = ?",
  ).bind(accountId, userId).first<StoredAccountToken>();
  if (!account) return { error: "GitHub account not found for the authenticated MouseClick user." };
  const limited = await enforceRateLimit(env, "mcp-github-read:" + userId + ":" + accountId, 120);
  if (limited) return { error: "GitHub API rate limit reached. Try again shortly." };
  const now = Math.floor(Date.now() / 1000);
  if (account.access_expires_at === null || account.access_expires_at > now + 60) {
    return decryptSecret(account.access_token_ciphertext, env.TOKEN_ENCRYPTION_KEY);
  }
  const refreshed = await refreshGitHubAccountToken(env, accountId, account);
  return typeof refreshed === "string"
    ? refreshed
    : { error: "GitHub authorization expired or could not be refreshed. Reconnect this account." };
}

function createMcpServer(env: McpEnv, userId: string, canWrite: boolean): McpServer {
  const server = new McpServer({ name: "MouseClick", version: "0.1.0" });

  server.registerTool(
    "mouseclick_github_accounts",
    {
      description: "List only the GitHub accounts linked to the authenticated MouseClick user. Returns account IDs needed by other MouseClick tools.",
    },
    async () => {
      const accounts = await env.DB.prepare(
        "SELECT id, login, avatar_url, created_at FROM github_accounts WHERE user_id = ? ORDER BY created_at ASC",
      ).bind(userId).run<{ id: string; login: string; avatar_url: string | null; created_at: string }>();
      return result({ accounts: accounts.results ?? [] });
    },
  );

  server.registerTool(
    "codespaces_list",
    {
      description: "List Codespaces owned by the selected linked GitHub account. The account must belong to the authenticated MouseClick user.",
      inputSchema: z.object({ accountId: z.string().min(12).max(64) }),
    },
    async ({ accountId }) => {
      const token = await accountToken(env, userId, accountId);
      if (typeof token !== "string") return result(token, true);
      const response = await githubApi(token, "/user/codespaces?per_page=100");
      if (!response.response.ok) return result({ error: "GitHub could not list Codespaces.", status: response.response.status }, true);
      const payload = response.payload as { codespaces?: unknown } | null;
      if (!payload || !Array.isArray(payload.codespaces)) return result({ error: "GitHub returned an invalid Codespaces list." }, true);
      const codespaces = payload.codespaces.map((item) => {
        const space = item as Record<string, unknown>;
        const repository = space.repository && typeof space.repository === "object"
          ? space.repository as Record<string, unknown> : {};
        const machine = space.machine && typeof space.machine === "object"
          ? space.machine as Record<string, unknown> : {};
        return {
          name: space.name,
          state: space.state,
          repository: repository.full_name,
          machine: machine.name,
          createdAt: space.created_at,
          lastUsedAt: space.last_used_at,
          idleTimeoutMinutes: space.idle_timeout_minutes,
        };
      });
      return result({ codespaces });
    },
  );

  server.registerTool(
    "codespace_start",
    {
      description: "Start an existing Codespace owned by the selected linked GitHub account. This never creates or deletes a Codespace. Requires mcp:write.",
      inputSchema: z.object({
        accountId: z.string().min(12).max(64),
        codespaceName: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
      }),
    },
    async ({ accountId, codespaceName }) => {
      if (!canWrite) return result({ error: "This operation requires the mcp:write permission. Reconnect MouseClick and approve write access." }, true);
      const token = await accountToken(env, userId, accountId);
      if (typeof token !== "string") return result(token, true);
      const existing = await githubApi(token, "/user/codespaces/" + encodeURIComponent(codespaceName));
      if (!existing.response.ok || !existing.payload || typeof existing.payload !== "object") {
        return result({ error: "Codespace not found for this GitHub account.", status: existing.response.status }, true);
      }
      const current = existing.payload as Record<string, unknown>;
      if (current.name !== codespaceName) return result({ error: "GitHub returned a different Codespace than requested." }, true);
      if (current.state === "Available") return result({ started: true, alreadyRunning: true, codespace: { name: current.name, state: current.state } });
      const started = await githubApi(token, "/user/codespaces/" + encodeURIComponent(codespaceName) + "/start", "POST");
      if (!started.response.ok) return result({ error: "GitHub could not start this Codespace.", status: started.response.status }, true);
      await recordAudit(env, userId, accountId, "codespace.start", codespaceName);
      return result({ accepted: true, codespace: started.payload });
    },
  );

  server.registerTool(
    "codespace_stop",
    {
      description: "Stop is intentionally unavailable until the authenticated runtime can drain AI operations and confirm filesystem saves. No stop request is sent and no Codespace is deleted.",
    },
    async () => result({
      stopped: false,
      code: "SAFE_SHUTDOWN_NOT_READY",
      message: "The persistent runtime save-and-acknowledgement bridge is not connected yet. No stop request was sent.",
    }, true),
  );

  return server;
}

const apiHandler = {
  async fetch(request: Request, env: McpEnv, ctx: unknown): Promise<Response> {
    const auth = ctx as AuthContext;
    const props = auth.props as OAuthProps | undefined;
    if (!props || typeof props.userId !== "string" || !props.userId) {
      return new Response("Invalid MouseClick authorization context.", { status: 401 });
    }
    if (!auth.auth?.scope?.includes("mcp:read")) {
      return new Response("Missing mcp:read scope.", { status: 403 });
    }
    const access = getMcpAccess(auth.auth.scope);
    if (!access.canRead) {
      return insufficientScope(auth.auth as never, ["mcp:read"]);
    }
    const canWrite = access.canWrite;
    const hostname = new URL(env.MCP_RESOURCE_URL).hostname;
    const handler = createMcpHandler(() => createMcpServer(env, props.userId, canWrite), {
      route: "/mcp",
      corsOptions: false,
      allowedHostnames: [hostname],
      allowedOriginHostnames: [hostname],
    });
    return handler(request, env, ctx as never);
  },
};

const defaultHandler = {
  async fetch(request: Request, env: McpEnv): Promise<Response> {
    if (new URL(request.url).pathname === "/authorize") return authorize(request, env);
    return legacyWorker.fetch(request, env);
  },
};

function validateProviderUrls(env: McpEnv): void {
  const app = new URL(env.APP_BASE_URL);
  const issuer = new URL(env.MCP_ISSUER_URL);
  const resource = new URL(env.MCP_RESOURCE_URL);
  const cleanOrigin = (url: URL) =>
    url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  if (!cleanOrigin(app) || app.pathname !== "/" ||
      !cleanOrigin(issuer) || issuer.pathname !== "/" ||
      !cleanOrigin(resource) || resource.pathname !== "/mcp" ||
      app.origin !== issuer.origin || issuer.origin !== resource.origin) {
    throw new Error("APP_BASE_URL, MCP_ISSUER_URL and MCP_RESOURCE_URL must share one HTTPS origin; MCP_RESOURCE_URL must end in /mcp.");
  }
}

function createProvider(env: McpEnv) {
  validateProviderUrls(env);
  return new OAuthProvider({
    apiRoute: "/mcp",
    apiHandler: apiHandler as never,
    defaultHandler: defaultHandler as never,
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: ["mcp:read", "mcp:write", "offline_access"],
    requiredScopes: ["mcp:read"],
    resourceMetadata: {
      resource: env.MCP_RESOURCE_URL,
      authorization_servers: [env.MCP_ISSUER_URL],
      resource_name: "MouseClick MCP",
    },
    clientIdMetadataDocumentEnabled: true,
    accessTokenTTL: 60 * 60,
    refreshTokenTTL: 60 * 60 * 24 * 30,
  } as never);
}

export default {
  async fetch(request: Request, env: McpEnv, ctx: unknown): Promise<Response> {
    try {
      return await createProvider(env).fetch(request, env as never, ctx as never);
    } catch {
      return new Response("MouseClick MCP request failed.", { status: 500 });
    }
  },
};
