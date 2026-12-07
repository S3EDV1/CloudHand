const GITHUB_API_URL = "https://api.github.com";
const GITHUB_API_VERSION = "2026-03-10";

export interface GitHubCodespace {
  id: number;
  name: string;
  display_name?: string | null;
  state: string;
  repository?: {
    id: number;
    full_name: string;
  };
  web_url?: string | null;
  machine?: {
    name: string;
    display_name?: string;
    cpus?: number;
    memory_in_bytes?: number;
  } | null;
  created_at?: string;
  updated_at?: string;
}

export interface CreateCodespaceInput {
  repositoryId: number;
  ref?: string;
  machine?: string;
  displayName?: string;
  idleTimeoutMinutes?: number;
}

export interface CodespacesClientOptions {
  fetchImpl?: typeof fetch;
}

function validateToken(token: string): void {
  if (!token || !token.trim()) throw new Error("A GitHub user access token is required.");
}

function validateCodespaceName(name: string): void {
  if (!/^[a-zA-Z0-9-]{1,64}$/.test(name)) {
    throw new Error("Invalid Codespace name.");
  }
}

async function request<T>(
  token: string,
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: Record<string, unknown>;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<T> {
  validateToken(token);
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(`${GITHUB_API_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });

  if (response.status === 204 || (response.status === 202 && options.method === "DELETE")) {
    return undefined as T;
  }
  const payload = await response.json().catch(() => null) as
    | T
    | { message?: string }
    | null;
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "message" in payload
      ? payload.message
      : undefined;
    throw new Error(`GitHub Codespaces API failed: HTTP ${response.status}${message ? ` - ${message}` : ""}`);
  }
  if (payload === null) throw new Error("GitHub Codespaces API returned an empty response.");
  return payload as T;
}

export async function listCodespaces(
  token: string,
  options: CodespacesClientOptions & { page?: number; perPage?: number } = {},
): Promise<GitHubCodespace[]> {
  const page = options.page ?? 1;
  const perPage = options.perPage ?? 100;
  if (!Number.isInteger(page) || page < 1) throw new Error("Page must be a positive integer.");
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) {
    throw new Error("perPage must be an integer between 1 and 100.");
  }
  const query = new URLSearchParams({ page: String(page), per_page: String(perPage) });
  const result = await request<{ codespaces: GitHubCodespace[] }>(
    token,
    `/user/codespaces?${query.toString()}`,
    { ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}) },
  );
  if (!Array.isArray(result.codespaces)) throw new Error("GitHub returned an invalid Codespaces list.");
  return result.codespaces;
}

export async function createCodespace(
  token: string,
  input: CreateCodespaceInput,
  options: CodespacesClientOptions = {},
): Promise<GitHubCodespace> {
  if (!Number.isSafeInteger(input.repositoryId) || input.repositoryId <= 0) {
    throw new Error("repositoryId must be a positive safe integer.");
  }
  if (input.ref !== undefined && (!input.ref.trim() || input.ref.length > 255)) {
    throw new Error("ref must contain between 1 and 255 characters.");
  }
  if (input.idleTimeoutMinutes !== undefined &&
      (!Number.isInteger(input.idleTimeoutMinutes) || input.idleTimeoutMinutes < 5 || input.idleTimeoutMinutes > 240)) {
    throw new Error("idleTimeoutMinutes must be an integer between 5 and 240.");
  }
  const body: Record<string, unknown> = { repository_id: input.repositoryId };
  if (input.ref) body.ref = input.ref;
  if (input.machine) body.machine = input.machine;
  if (input.displayName) body.display_name = input.displayName;
  if (input.idleTimeoutMinutes !== undefined) body.idle_timeout_minutes = input.idleTimeoutMinutes;
  return request<GitHubCodespace>(token, "/user/codespaces", {
    method: "POST",
    body,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
}

export async function getCodespace(
  token: string,
  name: string,
  options: CodespacesClientOptions = {},
): Promise<GitHubCodespace> {
  validateCodespaceName(name);
  return request<GitHubCodespace>(token, `/user/codespaces/${encodeURIComponent(name)}`, {
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
}

export async function startCodespace(
  token: string,
  name: string,
  options: CodespacesClientOptions = {},
): Promise<GitHubCodespace> {
  validateCodespaceName(name);
  return request<GitHubCodespace>(token, `/user/codespaces/${encodeURIComponent(name)}/start`, {
    method: "POST",
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
}

export async function stopCodespace(
  token: string,
  name: string,
  options: CodespacesClientOptions = {},
): Promise<GitHubCodespace> {
  validateCodespaceName(name);
  return request<GitHubCodespace>(token, `/user/codespaces/${encodeURIComponent(name)}/stop`, {
    method: "POST",
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
}

export async function deleteCodespace(
  token: string,
  name: string,
  options: CodespacesClientOptions = {},
): Promise<void> {
  validateCodespaceName(name);
  await request<void>(token, `/user/codespaces/${encodeURIComponent(name)}`, {
    method: "DELETE",
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
}
