interface D1Result<T = unknown> { results?: T[]; success: boolean; meta: { changes?: number }; }
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run<T = unknown>(): Promise<D1Result<T>>;
}
interface D1Database { prepare(query: string): D1PreparedStatement; }
interface Env {
  DB: D1Database;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  APP_BASE_URL: string;
  TOKEN_ENCRYPTION_KEY: string;
}
interface GitHubTokenResponse {
  access_token: string; token_type: string; scope?: string; expires_in?: number;
  refresh_token?: string; refresh_token_expires_in?: number;
}
interface GitHubProfile { id: number; login: string; avatar_url?: string; name?: string | null; }
interface OAuthTransaction {
  id: string; state_hash: string; browser_binding_hash: string; verifier_ciphertext: string;
  mode: "login" | "link"; user_id: string | null; expires_at: number;
}
interface SessionRow { user_id: string; expires_at: number; }

const encoder = new TextEncoder();
const SESSION_COOKIE = "__Host-mouseclick_session";
const OAUTH_COOKIE_PREFIX = "__Host-mouseclick_oauth_";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const OAUTH_TTL_SECONDS = 10 * 60;
const GITHUB_API_VERSION = "2026-03-10";
const MCP_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const CODESPACES_IDENTITY_CACHE_TTL_SECONDS = 60;
const codespacesIdentityCache = new Map<string, { githubUserId: number; expiresAt: number }>();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}
export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return toBase64Url(new Uint8Array(digest));
}
export async function createWorkerPkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomToken(32);
  return { verifier, challenge: await sha256(verifier) };
}
async function encryptionKey(encoded: string): Promise<CryptoKey> {
  const raw = fromBase64Url(encoded);
  if (raw.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  return crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function encryptSecret(plaintext: string, encodedKey: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(encodedKey);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(plaintext));
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ciphertext))}`;
}
export async function decryptSecret(value: string, encodedKey: string): Promise<string> {
  const [ivPart, cipherPart, extra] = value.split(".");
  if (!ivPart || !cipherPart || extra !== undefined) throw new Error("Invalid encrypted secret format.");
  const key = await encryptionKey(encodedKey);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(ivPart) as BufferSource },
    key,
    fromBase64Url(cipherPart) as BufferSource,
  );
  return new TextDecoder().decode(plaintext);
}
function cookieValue(request: Request, name: string): string | null {
  const cookie = request.headers.get("Cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}
function sessionCookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function oauthCookie(id: string, value: string, maxAge: number): string {
  return `${OAUTH_COOKIE_PREFIX}${id}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}
function redirect(url: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: url, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}
function appUrl(env: Env, path: string): string {
  const base = new URL(env.APP_BASE_URL);
  if ((base.protocol !== "https:" && base.hostname !== "localhost") ||
      base.username || base.password || base.search || base.hash) {
    throw new Error("APP_BASE_URL must be a clean HTTPS origin (localhost is allowed for development).");
  }
  return new URL(path, base).toString();
}
async function currentUser(request: Request, env: Env): Promise<string | null> {
  const raw = cookieValue(request, SESSION_COOKIE);
  if (!raw) return null;
  const row = await env.DB.prepare(
    "SELECT user_id, expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?",
  ).bind(await sha256(raw), Math.floor(Date.now() / 1000)).first<SessionRow>();
  return row?.user_id ?? null;
}
async function beginOAuth(request: Request, env: Env): Promise<Response> {
  const clientIp = request.headers.get("CF-Connecting-IP")?.trim() || "unknown";
  const rateLimit = await enforceRateLimit(env, "oauth-start:" + await sha256(clientIp), 30);
  if (rateLimit) return rateLimit;
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") === "link" ? "link" : "login";
  const userId = mode === "link" ? await currentUser(request, env) : null;
  if (mode === "link" && !userId) return json({ error: "Authentication required to link another GitHub account." }, 401);

  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM oauth_transactions WHERE expires_at <= ?").bind(now).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();

  const state = randomToken(32);
  const browserBinding = randomToken(32);
  const pkce = await createWorkerPkce();
  const id = randomToken(18);
  const verifierCiphertext = await encryptSecret(pkce.verifier, env.TOKEN_ENCRYPTION_KEY);
  await env.DB.prepare(
    "INSERT INTO oauth_transactions (id, state_hash, browser_binding_hash, verifier_ciphertext, mode, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, await sha256(state), await sha256(browserBinding), verifierCiphertext, mode, userId, now + OAUTH_TTL_SECONDS, now).run();

  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", appUrl(env, "/auth/github/callback"));
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", pkce.challenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  authorize.searchParams.set("allow_signup", "false");
  authorize.searchParams.set("scope", "offline_access");
  return redirect(authorize.toString(), [oauthCookie(id, browserBinding, OAUTH_TTL_SECONDS)]);
}
async function exchangeCode(env: Env, code: string, verifier: string): Promise<GitHubTokenResponse> {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET,
      code, redirect_uri: appUrl(env, "/auth/github/callback"), code_verifier: verifier,
    }),
  });
  const payload = await response.json() as Partial<GitHubTokenResponse> & { error?: string; error_description?: string };
  if (!response.ok || payload.error || !payload.access_token) throw new Error("GitHub authorization failed.");
  return payload as GitHubTokenResponse;
}
async function githubProfile(token: string): Promise<GitHubProfile> {
  const response = await fetch("https://api.github.com/user", {
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": GITHUB_API_VERSION },
  });
  if (!response.ok) throw new Error("Unable to verify the GitHub account.");
  const profile = await response.json() as Partial<GitHubProfile>;
  if (!Number.isSafeInteger(profile.id) || typeof profile.login !== "string" || !profile.login) {
    throw new Error("GitHub returned an invalid account profile.");
  }
  return profile as GitHubProfile;
}
async function finishOAuth(request: Request, env: Env): Promise<Response> {
  const clientIp = request.headers.get("CF-Connecting-IP")?.trim() || "unknown";
  const rateLimit = await enforceRateLimit(env, "oauth-callback:" + await sha256(clientIp), 60);
  if (rateLimit) return rateLimit;
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  if (!state || !code) return json({ error: "Missing OAuth state or authorization code." }, 400);

  const now = Math.floor(Date.now() / 1000);
  const candidate = await env.DB.prepare(
    "SELECT id, state_hash, browser_binding_hash, verifier_ciphertext, mode, user_id, expires_at FROM oauth_transactions WHERE state_hash = ? AND expires_at > ?",
  ).bind(await sha256(state), now).first<OAuthTransaction>();
  if (!candidate) return json({ error: "OAuth transaction expired, invalid, or already used." }, 400);

  const binding = cookieValue(request, `${OAUTH_COOKIE_PREFIX}${candidate.id}`);
  if (!binding || await sha256(binding) !== candidate.browser_binding_hash) {
    return json({ error: "OAuth callback does not match the browser that started sign-in." }, 400);
  }
  if (candidate.mode === "link" && (!candidate.user_id || await currentUser(request, env) !== candidate.user_id)) {
    return json({ error: "The signed-in MouseClick session changed during account linking." }, 401);
  }
  const transaction = await env.DB.prepare(
    "DELETE FROM oauth_transactions WHERE id = ? AND state_hash = ? AND expires_at > ? RETURNING id, state_hash, browser_binding_hash, verifier_ciphertext, mode, user_id, expires_at",
  ).bind(candidate.id, candidate.state_hash, now).first<OAuthTransaction>();
  if (!transaction) return json({ error: "OAuth transaction was already consumed." }, 400);

  const verifier = await decryptSecret(transaction.verifier_ciphertext, env.TOKEN_ENCRYPTION_KEY);
  const token = await exchangeCode(env, code, verifier);
  const profile = await githubProfile(token.access_token);
  const accountId = randomToken(18);
  const nowIso = new Date().toISOString();
  const accessCiphertext = await encryptSecret(token.access_token, env.TOKEN_ENCRYPTION_KEY);
  const refreshCiphertext = token.refresh_token ? await encryptSecret(token.refresh_token, env.TOKEN_ENCRYPTION_KEY) : null;
  const accessExpiresAt = token.expires_in ? now + token.expires_in : null;
  const refreshExpiresAt = token.refresh_token_expires_in ? now + token.refresh_token_expires_in : null;
  const clearOAuthCookie = oauthCookie(transaction.id, "", 0);

  let userId = transaction.user_id;
  if (transaction.mode === "link") {
    if (!userId) return json({ error: "Invalid account-link transaction." }, 400);
    const existing = await env.DB.prepare("SELECT user_id FROM github_accounts WHERE github_user_id = ?")
      .bind(profile.id).first<{ user_id: string }>();
    if (existing && existing.user_id !== userId) {
      return json({ error: "This GitHub account is already linked to another MouseClick user." }, 409);
    }
    if (!existing) {
      await env.DB.prepare(
        "INSERT INTO github_accounts (id, user_id, github_user_id, login, avatar_url, access_token_ciphertext, refresh_token_ciphertext, access_expires_at, refresh_expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(accountId, userId, profile.id, profile.login, profile.avatar_url ?? null, accessCiphertext, refreshCiphertext, accessExpiresAt, refreshExpiresAt, nowIso, nowIso).run();
    } else {
      await env.DB.prepare(
        "UPDATE github_accounts SET login = ?, avatar_url = ?, access_token_ciphertext = ?, refresh_token_ciphertext = ?, access_expires_at = ?, refresh_expires_at = ?, updated_at = ? WHERE user_id = ? AND github_user_id = ?",
      ).bind(profile.login, profile.avatar_url ?? null, accessCiphertext, refreshCiphertext, accessExpiresAt, refreshExpiresAt, nowIso, userId, profile.id).run();
    }
    return redirect(appUrl(env, "/dashboard?github=connected"), [clearOAuthCookie]);
  }

  const existing = await env.DB.prepare("SELECT user_id FROM github_accounts WHERE github_user_id = ?")
    .bind(profile.id).first<{ user_id: string }>();
  if (existing) {
    userId = existing.user_id;
    await env.DB.prepare(
      "UPDATE github_accounts SET login = ?, avatar_url = ?, access_token_ciphertext = ?, refresh_token_ciphertext = ?, access_expires_at = ?, refresh_expires_at = ?, updated_at = ? WHERE user_id = ? AND github_user_id = ?",
    ).bind(profile.login, profile.avatar_url ?? null, accessCiphertext, refreshCiphertext, accessExpiresAt, refreshExpiresAt, nowIso, userId, profile.id).run();
  } else {
    userId = randomToken(18);
    await env.DB.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").bind(userId, nowIso).run();
    await env.DB.prepare(
      "INSERT INTO github_accounts (id, user_id, github_user_id, login, avatar_url, access_token_ciphertext, refresh_token_ciphertext, access_expires_at, refresh_expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(accountId, userId, profile.id, profile.login, profile.avatar_url ?? null, accessCiphertext, refreshCiphertext, accessExpiresAt, refreshExpiresAt, nowIso, nowIso).run();
  }

  const session = randomToken(32);
  const sessionExpires = now + SESSION_TTL_SECONDS;
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(session), userId, sessionExpires, nowIso).run();
  return redirect(appUrl(env, "/dashboard"), [sessionCookie(session, SESSION_TTL_SECONDS), clearOAuthCookie]);
}

interface StoredAccountToken {
  access_token_ciphertext: string;
  refresh_token_ciphertext: string | null;
  access_expires_at: number | null;
  refresh_expires_at: number | null;
}
interface GitHubRefreshResponse extends GitHubTokenResponse {
  error?: string;
  error_description?: string;
}
async function refreshGitHubAccountToken(
  env: Env,
  accountId: string,
  account: StoredAccountToken,
): Promise<string | Response> {
  const now = Math.floor(Date.now() / 1000);
  if (!account.refresh_token_ciphertext || (account.refresh_expires_at !== null && account.refresh_expires_at <= now)) {
    return json({ error: "GitHub authorization expired. Reconnect this account." }, 401);
  }
  const oldRefreshToken = await decryptSecret(account.refresh_token_ciphertext, env.TOKEN_ENCRYPTION_KEY);
  const refreshUrl = new URL("https://github.com/login/oauth/access_token");
  refreshUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  refreshUrl.searchParams.set("client_secret", env.GITHUB_CLIENT_SECRET);
  refreshUrl.searchParams.set("grant_type", "refresh_token");
  refreshUrl.searchParams.set("refresh_token", oldRefreshToken);
  const response = await fetch(refreshUrl, {
    method: "POST",
    headers: { Accept: "application/json" },
  });
  const payload = await response.json().catch(() => null) as GitHubRefreshResponse | null;
  if (!response.ok || !payload || payload.error || !payload.access_token ||
      !payload.refresh_token || !payload.expires_in || !payload.refresh_token_expires_in) {
    const latest = await env.DB.prepare(
      "SELECT access_token_ciphertext, refresh_token_ciphertext, access_expires_at, refresh_expires_at FROM github_accounts WHERE id = ?",
    ).bind(accountId).first<StoredAccountToken>();
    if (latest?.access_expires_at && latest.access_expires_at > Math.floor(Date.now() / 1000) + 30) {
      return decryptSecret(latest.access_token_ciphertext, env.TOKEN_ENCRYPTION_KEY);
    }
    return json({ error: "GitHub authorization expired or was revoked. Reconnect this account." }, 401);
  }
  const accessCiphertext = await encryptSecret(payload.access_token, env.TOKEN_ENCRYPTION_KEY);
  const refreshCiphertext = await encryptSecret(payload.refresh_token, env.TOKEN_ENCRYPTION_KEY);
  const updated = await env.DB.prepare(
    "UPDATE github_accounts SET access_token_ciphertext = ?, refresh_token_ciphertext = ?, access_expires_at = ?, refresh_expires_at = ?, updated_at = ? WHERE id = ? AND refresh_token_ciphertext = ?",
  ).bind(
    accessCiphertext, refreshCiphertext, now + payload.expires_in,
    now + payload.refresh_token_expires_in, new Date().toISOString(),
    accountId, account.refresh_token_ciphertext,
  ).run();
  if ((updated.meta?.changes ?? 0) === 0) {
    const latest = await env.DB.prepare(
      "SELECT access_token_ciphertext, refresh_token_ciphertext, access_expires_at, refresh_expires_at FROM github_accounts WHERE id = ?",
    ).bind(accountId).first<StoredAccountToken>();
    if (latest?.access_expires_at && latest.access_expires_at > Math.floor(Date.now() / 1000) + 30) {
      return decryptSecret(latest.access_token_ciphertext, env.TOKEN_ENCRYPTION_KEY);
    }
    return json({ error: "GitHub token rotation conflicted. Reconnect this account." }, 409);
  }
  return payload.access_token;
}
async function selectedAccountToken(request: Request, env: Env, accountId: string): Promise<{ token: string } | Response> {
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(accountId)) return json({ error: "Invalid GitHub account ID." }, 400);
  const account = await env.DB.prepare(
    "SELECT access_token_ciphertext, refresh_token_ciphertext, access_expires_at, refresh_expires_at FROM github_accounts WHERE id = ? AND user_id = ?",
  ).bind(accountId, userId).first<StoredAccountToken>();
  if (!account) return json({ error: "GitHub account not found for this user." }, 404);
  const readLimit = await enforceRateLimit(env, "github-read:" + userId + ":" + accountId, 120);
  if (readLimit) return readLimit;
  const now = Math.floor(Date.now() / 1000);
  if (account.access_expires_at === null || account.access_expires_at > now + 60) {
    return { token: await decryptSecret(account.access_token_ciphertext, env.TOKEN_ENCRYPTION_KEY) };
  }
  const refreshed = await refreshGitHubAccountToken(env, accountId, account);
  return typeof refreshed === "string" ? { token: refreshed } : refreshed;
}
async function githubApi(token: string, path: string, method = "GET", body?: unknown): Promise<{ response: Response; payload: unknown }> {
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  return { response, payload };
}
function githubFailure(status: number, payload: unknown): Response {
  const message = payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
    ? payload.message : "GitHub API request failed.";
  return json({ error: message }, status);
}
async function enforceRateLimit(env: Env, key: string, limit: number): Promise<Response | null> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / 60) * 60;
  await env.DB.prepare("DELETE FROM rate_limit_buckets WHERE window_start < ?").bind(now - 120).run();
  await env.DB.prepare(
    "INSERT INTO rate_limit_buckets (bucket_key, window_start, request_count) VALUES (?, ?, 1) " +
    "ON CONFLICT(bucket_key, window_start) DO UPDATE SET request_count = request_count + 1",
  ).bind(key, windowStart).run();
  const row = await env.DB.prepare(
    "SELECT request_count FROM rate_limit_buckets WHERE bucket_key = ? AND window_start = ?",
  ).bind(key, windowStart).first<{ request_count: number }>();
  if (!row || !Number.isInteger(row.request_count)) throw new Error("Rate-limit storage did not return a valid counter.");
  if (row.request_count <= limit) return null;
  return json(
    { error: "Too many requests. Try again shortly." },
    429,
    { "Retry-After": String(60 - (now - windowStart)) },
  );
}
async function recordAudit(
  env: Env,
  userId: string,
  accountId: string,
  action: string,
  resourceId: string | null,
): Promise<void> {
  try {
    await env.DB.prepare(
      "INSERT INTO audit_events (id, user_id, account_id, action, resource_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(randomToken(18), userId, accountId, action, resourceId, Math.floor(Date.now() / 1000)).run();
  } catch {
    // Do not turn a completed GitHub mutation into an apparent failure that a client might retry.
    console.error("MouseClick audit event write failed.");
  }
}

function hasSameOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(env.APP_BASE_URL).origin; } catch { return false; }
}
async function listAccountRepositories(request: Request, env: Env, accountId: string): Promise<Response> {
  const selected = await selectedAccountToken(request, env, accountId);
  if (selected instanceof Response) return selected;
  const result = await githubApi(selected.token, "/user/repos?per_page=100&sort=updated");
  if (!result.response.ok) return githubFailure(result.response.status, result.payload);
  if (!Array.isArray(result.payload)) return json({ error: "GitHub returned an invalid repository list." }, 502);
  const repositories = result.payload.map((item) => {
    const repo = item as Record<string, unknown>;
    return {
      id: repo.id, name: repo.name, full_name: repo.full_name, private: repo.private,
      html_url: repo.html_url, default_branch: repo.default_branch,
    };
  });
  return json({ repositories });
}
async function listAccountCodespaces(request: Request, env: Env, accountId: string): Promise<Response> {
  const selected = await selectedAccountToken(request, env, accountId);
  if (selected instanceof Response) return selected;
  const pageText = new URL(request.url).searchParams.get("page") ?? "1";
  const page = Number(pageText);
  if (!Number.isInteger(page) || page < 1 || page > 1000) return json({ error: "page must be an integer between 1 and 1000." }, 400);
  const result = await githubApi(selected.token, `/user/codespaces?per_page=100&page=${page}`);
  if (!result.response.ok) return githubFailure(result.response.status, result.payload);
  if (!result.payload || typeof result.payload !== "object" || !Array.isArray((result.payload as { codespaces?: unknown }).codespaces)) {
    return json({ error: "GitHub returned an invalid Codespaces list." }, 502);
  }
  return json(result.payload);
}
async function readLimitedRequestBody(request: Request, maxBytes: number): Promise<{ text: string } | Response> {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength !== null) {
    const declaredLength = Number(contentLength);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) {
      return json({ error: "Invalid Content-Length header." }, 400);
    }
    if (declaredLength > maxBytes) return json({ error: "Request body is too large." }, 413);
  }
  if (!request.body) return { text: "" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return json({ error: "Request body is too large." }, 413);
      }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return json({ error: "Request body is invalid or could not be read." }, 400);
  } finally {
    reader.releaseLock();
  }
}

async function createAccountCodespace(request: Request, env: Env, accountId: string): Promise<Response> {
  if (!hasSameOrigin(request, env)) return json({ error: "Invalid request origin." }, 403);
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "Content-Type must be application/json." }, 415);
  }
  const limitedBody = await readLimitedRequestBody(request, 8192);
  if (limitedBody instanceof Response) return limitedBody;
  const raw = limitedBody.text;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid JSON object.");
    body = parsed as Record<string, unknown>;
  } catch { return json({ error: "Invalid JSON body." }, 400); }
  const allowed = new Set(["repositoryId", "ref", "machine", "displayName", "idleTimeoutMinutes"]);
  if (Object.keys(body).some((key) => !allowed.has(key))) return json({ error: "Unknown create option." }, 400);
  const repositoryId = body.repositoryId;
  if (!Number.isSafeInteger(repositoryId) || Number(repositoryId) <= 0) return json({ error: "repositoryId must be a positive safe integer." }, 400);
  if (body.ref !== undefined && (typeof body.ref !== "string" || !body.ref.trim() || body.ref.length > 255)) return json({ error: "ref must be a non-empty string up to 255 characters." }, 400);
  if (body.machine !== undefined && (typeof body.machine !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(body.machine))) return json({ error: "Invalid machine name." }, 400);
  if (body.displayName !== undefined && (typeof body.displayName !== "string" || !body.displayName.trim() || body.displayName.length > 64)) return json({ error: "Invalid displayName." }, 400);
  if (body.idleTimeoutMinutes !== undefined && (!Number.isInteger(body.idleTimeoutMinutes) || Number(body.idleTimeoutMinutes) < 5 || Number(body.idleTimeoutMinutes) > 240)) return json({ error: "idleTimeoutMinutes must be between 5 and 240." }, 400);

  const selected = await selectedAccountToken(request, env, accountId);
  if (selected instanceof Response) return selected;
  const mutationLimit = await enforceRateLimit(env, "codespace-create:" + accountId, 5);
  if (mutationLimit) return mutationLimit;
  const repoCheck = await githubApi(selected.token, `/repositories/${Number(repositoryId)}`);
  if (!repoCheck.response.ok) return githubFailure(repoCheck.response.status, repoCheck.payload);
  const createBody: Record<string, unknown> = { repository_id: Number(repositoryId) };
  if (body.ref !== undefined) createBody.ref = body.ref;
  if (body.machine !== undefined) createBody.machine = body.machine;
  if (body.displayName !== undefined) createBody.display_name = body.displayName;
  if (body.idleTimeoutMinutes !== undefined) createBody.idle_timeout_minutes = body.idleTimeoutMinutes;
  const result = await githubApi(selected.token, "/user/codespaces", "POST", createBody);
  if (!result.response.ok) return githubFailure(result.response.status, result.payload);
  const userId = await currentUser(request, env);
  if (userId) await recordAudit(env, userId, accountId, "codespace.create", String(repositoryId));
  return json({ codespace: result.payload, accepted: true }, result.response.status);
}
async function changeCodespaceState(request: Request, env: Env, accountId: string, name: string, action: "start" | "stop" | "delete"): Promise<Response> {
  if (!hasSameOrigin(request, env)) return json({ error: "Invalid request origin." }, 403);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(name)) return json({ error: "Invalid Codespace name." }, 400);
  const selected = await selectedAccountToken(request, env, accountId);
  if (selected instanceof Response) return selected;
  const mutationLimit = await enforceRateLimit(env, "codespace-state:" + accountId, 10);
  if (mutationLimit) return mutationLimit;
  if (action === "delete") {
    if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) return json({ error: "Explicit JSON confirmation is required." }, 415);
    let confirmation: unknown;
    try { confirmation = await request.json(); } catch { return json({ error: "Invalid confirmation body." }, 400); }
    if (!confirmation || typeof confirmation !== "object" || (confirmation as { confirm?: unknown }).confirm !== true) {
      return json({ error: "Set confirm=true to permanently delete this Codespace." }, 400);
    }
  }
  const path = `/user/codespaces/${encodeURIComponent(name)}${action === "delete" ? "" : `/${action}`}`;
  const result = await githubApi(selected.token, path, action === "delete" ? "DELETE" : "POST");
  if (!result.response.ok) return githubFailure(result.response.status, result.payload);
  const userId = await currentUser(request, env);
  if (userId) await recordAudit(env, userId, accountId, "codespace." + action, name);
  if (action === "delete") return json({ accepted: true, name }, result.response.status === 204 ? 200 : result.response.status);
  return json({ accepted: true, codespace: result.payload }, result.response.status);
}

interface McpTokenRow {
  id: string;
  user_id: string;
  account_id: string;
  github_user_id: number;
  codespace_name: string;
  repository_full_name: string;
  scopes_json: string;
  created_at: number;
  expires_at: number;
  revoked_at: number | null;
  last_used_at: number | null;
}

async function createMcpToken(
  request: Request,
  env: Env,
  accountId: string,
  codespaceName: string,
): Promise<Response> {
  if (!hasSameOrigin(request, env)) return json({ error: "Invalid request origin." }, 403);
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(accountId) || !/^[A-Za-z0-9-]{1,64}$/.test(codespaceName)) {
    return json({ error: "Invalid GitHub account or Codespace." }, 400);
  }
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  const rateLimit = await enforceRateLimit(env, "mcp-token-create:" + userId + ":" + accountId, 5);
  if (rateLimit) return rateLimit;

  const selected = await selectedAccountToken(request, env, accountId);
  if (selected instanceof Response) return selected;
  const account = await env.DB.prepare(
    "SELECT github_user_id FROM github_accounts WHERE id = ? AND user_id = ?",
  ).bind(accountId, userId).first<{ github_user_id: number }>();
  if (!account) return json({ error: "GitHub account not found for this user." }, 404);

  const result = await githubApi(selected.token, `/user/codespaces/${encodeURIComponent(codespaceName)}`);
  if (!result.response.ok) return githubFailure(result.response.status, result.payload);
  if (!result.payload || typeof result.payload !== "object") {
    return json({ error: "GitHub returned an invalid Codespace response." }, 502);
  }
  const codespace = result.payload as {
    name?: unknown;
    owner?: { id?: unknown };
    repository?: { full_name?: unknown };
  };
  if (codespace.name !== codespaceName || Number(codespace.owner?.id) !== account.github_user_id) {
    return json({ error: "The selected Codespace does not belong to this linked GitHub account." }, 403);
  }
  const repository = codespace.repository?.full_name;
  if (typeof repository !== "string" || !repository.trim() || repository.length > 255) {
    return json({ error: "GitHub returned an invalid Codespace repository." }, 502);
  }

  const rawToken = randomToken(32);
  const tokenId = randomToken(18);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + MCP_TOKEN_TTL_SECONDS;
  await env.DB.prepare(
    "INSERT INTO mcp_tokens (id, token_hash, user_id, account_id, github_user_id, codespace_name, repository_full_name, scopes_json, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(
    tokenId, await sha256(rawToken), userId, accountId, account.github_user_id,
    codespaceName, repository, JSON.stringify(["mcp"]), now, expiresAt,
  ).run();
  await recordAudit(env, userId, accountId, "mcp.token.create", tokenId);
  return json({
    token: { id: tokenId, codespaceName, repository, createdAt: now, expiresAt },
    bearerToken: rawToken,
  }, 201);
}

async function listMcpTokens(
  request: Request,
  env: Env,
  accountId: string,
  codespaceName: string,
): Promise<Response> {
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(accountId) || !/^[A-Za-z0-9-]{1,64}$/.test(codespaceName)) {
    return json({ error: "Invalid GitHub account or Codespace." }, 400);
  }
  const account = await env.DB.prepare(
    "SELECT id FROM github_accounts WHERE id = ? AND user_id = ?",
  ).bind(accountId, userId).first<{ id: string }>();
  if (!account) return json({ error: "GitHub account not found for this user." }, 404);
  const result = await env.DB.prepare(
    "SELECT id, codespace_name, repository_full_name, scopes_json, created_at, expires_at, revoked_at, last_used_at FROM mcp_tokens WHERE user_id = ? AND account_id = ? AND codespace_name = ? ORDER BY created_at DESC LIMIT 50",
  ).bind(userId, accountId, codespaceName).run<{
    id: string; codespace_name: string; repository_full_name: string; scopes_json: string;
    created_at: number; expires_at: number; revoked_at: number | null; last_used_at: number | null;
  }>();
  return json({
    tokens: (result.results ?? []).map((row) => ({
      id: row.id,
      codespaceName: row.codespace_name,
      repository: row.repository_full_name,
      scopes: JSON.parse(row.scopes_json) as string[],
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at,
      lastUsedAt: row.last_used_at,
    })),
  });
}

async function revokeMcpToken(request: Request, env: Env, tokenId: string): Promise<Response> {
  if (!hasSameOrigin(request, env)) return json({ error: "Invalid request origin." }, 403);
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(tokenId)) return json({ error: "Invalid MCP token ID." }, 400);
  const token = await env.DB.prepare(
    "SELECT account_id, revoked_at FROM mcp_tokens WHERE id = ? AND user_id = ?",
  ).bind(tokenId, userId).first<{ account_id: string; revoked_at: number | null }>();
  if (!token) return json({ error: "MCP token not found." }, 404);
  if (token.revoked_at === null) {
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare(
      "UPDATE mcp_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
    ).bind(now, tokenId, userId).run();
    await recordAudit(env, userId, token.account_id, "mcp.token.revoke", tokenId);
  }
  return json({ accepted: true, id: tokenId, revoked: true });
}

async function codespacesGitHubUserId(token: string): Promise<number | null> {
  if (token.length < 20 || token.length > 8192) return null;
  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const cached = codespacesIdentityCache.get(tokenHash);
  if (cached && cached.expiresAt > now) return cached.githubUserId;

  const result = await githubApi(token, "/user");
  if (!result.response.ok || !result.payload || typeof result.payload !== "object") return null;
  const githubUserId = Number((result.payload as { id?: unknown }).id);
  if (!Number.isSafeInteger(githubUserId) || githubUserId <= 0) return null;

  if (codespacesIdentityCache.size > 512) {
    for (const [key, value] of codespacesIdentityCache) {
      if (value.expiresAt <= now) codespacesIdentityCache.delete(key);
    }
    if (codespacesIdentityCache.size > 512) {
      const oldest = codespacesIdentityCache.keys().next().value;
      if (oldest) codespacesIdentityCache.delete(oldest);
    }
  }
  codespacesIdentityCache.set(tokenHash, {
    githubUserId,
    expiresAt: now + CODESPACES_IDENTITY_CACHE_TTL_SECONDS,
  });
  return githubUserId;
}

async function authorizeMcpToken(request: Request, env: Env): Promise<Response> {
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "Content-Type must be application/json." }, 415);
  }
  const authorization = request.headers.get("Authorization") ?? "";
  const bearer = authorization.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/);
  const codespacesToken = request.headers.get("X-MouseClick-Codespaces-Token")?.trim() ?? "";
  if (!bearer || !codespacesToken) return json({ error: "Invalid MCP credentials." }, 401);

  const limitedBody = await readLimitedRequestBody(request, 4096);
  if (limitedBody instanceof Response) return limitedBody;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(limitedBody.text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid JSON.");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }
  if (Object.keys(body).some((key) => !["codespaceName", "repository"].includes(key)) ||
      typeof body.codespaceName !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(body.codespaceName) ||
      typeof body.repository !== "string" || !body.repository.trim() || body.repository.length > 255) {
    return json({ error: "Invalid Codespace identity." }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const token = await env.DB.prepare(
    "SELECT id, user_id, account_id, github_user_id, codespace_name, repository_full_name, scopes_json, expires_at, revoked_at FROM mcp_tokens WHERE token_hash = ?",
  ).bind(await sha256(bearer[1]!)).first<{
    id: string; user_id: string; account_id: string; github_user_id: number;
    codespace_name: string; repository_full_name: string; scopes_json: string;
    expires_at: number; revoked_at: number | null;
  }>();
  if (!token || token.revoked_at !== null || token.expires_at <= now) {
    return json({ error: "Invalid or expired MCP token." }, 401);
  }
  if (token.codespace_name !== body.codespaceName || token.repository_full_name !== body.repository) {
    return json({ error: "MCP token is not valid for this Codespace." }, 403);
  }
  const rateLimit = await enforceRateLimit(env, "mcp-authorize:" + token.id, 120);
  if (rateLimit) return rateLimit;

  const githubUserId = await codespacesGitHubUserId(codespacesToken);
  if (githubUserId === null) return json({ error: "Codespaces GitHub identity could not be verified." }, 401);
  if (githubUserId !== token.github_user_id) {
    return json({ error: "Codespaces GitHub identity does not match the token owner." }, 403);
  }

  await env.DB.prepare("UPDATE mcp_tokens SET last_used_at = ? WHERE id = ? AND revoked_at IS NULL")
    .bind(now, token.id).run();
  let scopes: string[];
  try {
    const parsed: unknown = JSON.parse(token.scopes_json);
    scopes = Array.isArray(parsed) && parsed.every((scope) => typeof scope === "string") ? parsed : [];
  } catch {
    scopes = [];
  }
  if (!scopes.includes("mcp")) return json({ error: "MCP token has no MCP scope." }, 403);
  return json({
    userId: token.user_id,
    accountId: token.account_id,
    codespaceName: token.codespace_name,
    repository: token.repository_full_name,
    scopes,
    expiresAt: token.expires_at,
  });
}

async function me(request: Request, env: Env): Promise<Response> {
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  const accounts = await env.DB.prepare(
    "SELECT id, github_user_id, login, avatar_url, access_expires_at, refresh_expires_at, created_at FROM github_accounts WHERE user_id = ? ORDER BY created_at ASC",
  ).bind(userId).run<{ id: string; github_user_id: number; login: string; avatar_url: string | null; access_expires_at: number | null; refresh_expires_at: number | null; created_at: string }>();
  return json({ userId, githubAccounts: accounts.results ?? [] });
}
async function listSessions(request: Request, env: Env): Promise<Response> {
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  const rateLimit = await enforceRateLimit(env, "session-list:" + userId, 60);
  if (rateLimit) return rateLimit;
  const rawToken = cookieValue(request, SESSION_COOKIE);
  if (!rawToken) return json({ error: "Authentication required." }, 401);
  const currentTokenHash = await sha256(rawToken);
  const result = await env.DB.prepare(
    "SELECT identifiers.session_id, sessions.token_hash, sessions.created_at, sessions.expires_at FROM sessions JOIN session_identifiers AS identifiers ON identifiers.token_hash = sessions.token_hash WHERE sessions.user_id = ? AND sessions.expires_at > ? ORDER BY CASE WHEN sessions.token_hash = ? THEN 0 ELSE 1 END, sessions.created_at DESC LIMIT 50",
  ).bind(userId, Math.floor(Date.now() / 1000), currentTokenHash).run<{
    session_id: string; token_hash: string; created_at: string; expires_at: number;
  }>();
  return json({
    sessions: (result.results ?? []).map((session) => ({
      sessionId: session.session_id,
      createdAt: session.created_at,
      expiresAt: session.expires_at,
      isCurrent: session.token_hash === currentTokenHash,
    })),
  });
}

async function revokeOtherSessions(request: Request, env: Env): Promise<Response> {
  if (!hasSameOrigin(request, env)) return json({ error: "Invalid request origin." }, 403);
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  const rawToken = cookieValue(request, SESSION_COOKIE);
  if (!rawToken) return json({ error: "Authentication required." }, 401);
  const rateLimit = await enforceRateLimit(env, "session-revoke:" + userId, 5);
  if (rateLimit) return rateLimit;
  const currentTokenHash = await sha256(rawToken);
  const result = await env.DB.prepare(
    "DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?",
  ).bind(userId, currentTokenHash).run();
  return json({ revoked: result.meta?.changes ?? 0 });
}

async function revokeSession(request: Request, env: Env, sessionId: string): Promise<Response> {
  if (!hasSameOrigin(request, env)) return json({ error: "Invalid request origin." }, 403);
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  const rateLimit = await enforceRateLimit(env, "session-revoke:" + userId, 5);
  if (rateLimit) return rateLimit;
  const rawToken = cookieValue(request, SESSION_COOKIE);
  if (!rawToken) return json({ error: "Authentication required." }, 401);
  const currentTokenHash = await sha256(rawToken);
  const result = await env.DB.prepare(
    "DELETE FROM sessions WHERE token_hash = (SELECT token_hash FROM session_identifiers WHERE session_id = ?) AND user_id = ? AND token_hash <> ?",
  ).bind(sessionId, userId, currentTokenHash).run();
  if ((result.meta?.changes ?? 0) === 0) return json({ error: "Session not found." }, 404);
  await env.DB.prepare(
    "INSERT INTO audit_events (id, user_id, account_id, action, resource_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(randomToken(18), userId, "security", "session.revoke", sessionId, Math.floor(Date.now() / 1000)).run();
  return json({ revoked: true });
}

async function listActivity(request: Request, env: Env): Promise<Response> {
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  const rateLimit = await enforceRateLimit(env, "activity-list:" + userId, 60);
  if (rateLimit) return rateLimit;
  const result = await env.DB.prepare(
    "SELECT action, account_id, resource_id, created_at FROM audit_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
  ).bind(userId).run<{
    action: string; account_id: string; resource_id: string | null; created_at: number;
  }>();
  return json({
    events: (result.results ?? []).map((event) => ({
      action: event.action,
      accountId: event.account_id,
      resourceId: event.resource_id,
      createdAt: event.created_at,
    })),
  });
}

async function unlinkGitHubAccount(request: Request, env: Env, accountId: string): Promise<Response> {
  if (!hasSameOrigin(request, env)) return json({ error: "Invalid request origin." }, 403);
  const userId = await currentUser(request, env);
  if (!userId) return json({ error: "Authentication required." }, 401);
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(accountId)) return json({ error: "Invalid GitHub account ID." }, 400);
  const unlinkLimit = await enforceRateLimit(env, "account-unlink:" + userId, 5);
  if (unlinkLimit) return unlinkLimit;
  const account = await env.DB.prepare(
    "SELECT access_token_ciphertext FROM github_accounts WHERE id = ? AND user_id = ?",
  ).bind(accountId, userId).first<{ access_token_ciphertext: string }>();
  if (!account) return json({ error: "GitHub account not found for this user." }, 404);
  const token = await decryptSecret(account.access_token_ciphertext, env.TOKEN_ENCRYPTION_KEY);
  const credentials = btoa(env.GITHUB_CLIENT_ID + ":" + env.GITHUB_CLIENT_SECRET);
  const revoke = await fetch(
    "https://api.github.com/applications/" + encodeURIComponent(env.GITHUB_CLIENT_ID) + "/grant",
    {
      method: "DELETE",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Basic " + credentials,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
      },
      body: JSON.stringify({ access_token: token }),
    },
  );
  if (revoke.status !== 204) {
    return json({ error: "GitHub did not confirm token revocation. The account was not unlinked." }, 502);
  }
  await env.DB.prepare("DELETE FROM github_accounts WHERE id = ? AND user_id = ?").bind(accountId, userId).run();
  await recordAudit(env, userId, accountId, "github_account.unlink", null);
  return json({ ok: true, revoked: true });
}
async function logout(request: Request, env: Env): Promise<Response> {
  const raw = cookieValue(request, SESSION_COOKIE);
  if (raw) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(raw)).run();
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/healthz") return json({ status: "ok" });
      if (request.method === "GET" && url.pathname === "/auth/github/start") return await beginOAuth(request, env);
      if (request.method === "GET" && url.pathname === "/auth/github/callback") return await finishOAuth(request, env);
      if (request.method === "GET" && url.pathname === "/api/me") return await me(request, env);
      if (request.method === "GET" && url.pathname === "/api/sessions") return await listSessions(request, env);
      if (request.method === "POST" && url.pathname === "/api/sessions/revoke-others") return await revokeOtherSessions(request, env);
      const revokeSessionMatch = url.pathname.match(/^\/api\/sessions\/([A-Za-z0-9_-]{16,64})$/);
      if (request.method === "DELETE" && revokeSessionMatch) return await revokeSession(request, env, revokeSessionMatch[1]!);
      if (request.method === "GET" && url.pathname === "/api/activity") return await listActivity(request, env);
      if (request.method === "POST" && url.pathname === "/api/mcp/authorize") return await authorizeMcpToken(request, env);
      const revokeMcpTokenMatch = url.pathname.match(/^\/api\/mcp\/tokens\/([A-Za-z0-9_-]{16,64})$/);
      if (request.method === "DELETE" && revokeMcpTokenMatch) return await revokeMcpToken(request, env, revokeMcpTokenMatch[1]!);
      const mcpTokensMatch = url.pathname.match(/^\/api\/github\/accounts\/([A-Za-z0-9_-]{12,64})\/codespaces\/([A-Za-z0-9-]{1,64})\/mcp-tokens?$/);
      if (mcpTokensMatch && request.method === "POST" && url.pathname.endsWith("/mcp-token")) {
        return await createMcpToken(request, env, mcpTokensMatch[1]!, mcpTokensMatch[2]!);
      }
      if (mcpTokensMatch && request.method === "GET" && url.pathname.endsWith("/mcp-tokens")) {
        return await listMcpTokens(request, env, mcpTokensMatch[1]!, mcpTokensMatch[2]!);
      }
      const unlinkMatch = url.pathname.match(/^\/api\/github\/accounts\/([A-Za-z0-9_-]{12,64})$/);
      if (request.method === "DELETE" && unlinkMatch) return await unlinkGitHubAccount(request, env, unlinkMatch[1]!);
      const reposMatch = url.pathname.match(/^\/api\/github\/accounts\/([A-Za-z0-9_-]{12,64})\/repositories$/);
      if (request.method === "GET" && reposMatch) return await listAccountRepositories(request, env, reposMatch[1]!);
      const spacesMatch = url.pathname.match(/^\/api\/github\/accounts\/([A-Za-z0-9_-]{12,64})\/codespaces$/);
      if (request.method === "GET" && spacesMatch) return await listAccountCodespaces(request, env, spacesMatch[1]!);
      if (request.method === "POST" && spacesMatch) return await createAccountCodespace(request, env, spacesMatch[1]!);
      const spaceAction = url.pathname.match(/^\/api\/github\/accounts\/([A-Za-z0-9_-]{12,64})\/codespaces\/([A-Za-z0-9-]{1,64})(?:\/(start|stop))?$/);
      if (spaceAction && request.method === "DELETE" && !spaceAction[3]) return await changeCodespaceState(request, env, spaceAction[1]!, spaceAction[2]!, "delete");
      if (spaceAction && request.method === "POST" && (spaceAction[3] === "start" || spaceAction[3] === "stop")) return await changeCodespaceState(request, env, spaceAction[1]!, spaceAction[2]!, spaceAction[3]);
      if (request.method === "POST" && url.pathname === "/auth/logout") {
        if (!hasSameOrigin(request, env)) return json({ error: "Invalid request origin." }, 403);
        return await logout(request, env);
      }
      return json({ error: "Not found." }, 404);
    } catch {
      return json({ error: "Internal server error." }, 500);
    }
  },
};
