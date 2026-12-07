import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
const GITHUB_API_URL = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";

export interface PkcePair {
  verifier: string;
  challenge: string;
}

export interface GitHubAppOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface GitHubUser {
  id: number;
  login: string;
  avatar_url?: string;
  name?: string | null;
}

export interface GitHubUserAccessToken {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
}

export function createOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

export function createPkcePair(): PkcePair {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function verifyOAuthState(expected: string, received: string): boolean {
  if (!expected || !received) return false;
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(received);
  if (expectedBytes.length !== receivedBytes.length) return false;
  return timingSafeEqual(expectedBytes, receivedBytes);
}

export function buildGitHubAppAuthorizationUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  login?: string;
}): string {
  if (!input.clientId || !input.state || !input.codeChallenge) {
    throw new Error("GitHub OAuth client ID, state, and PKCE challenge are required.");
  }
  const redirect = new URL(input.redirectUri);
  if (redirect.protocol !== "https:" && redirect.hostname !== "localhost") {
    throw new Error("GitHub OAuth redirect URI must use HTTPS (localhost is allowed for development).");
  }

  const url = new URL(GITHUB_AUTHORIZE_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", redirect.toString());
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("allow_signup", "false");
  if (input.login) url.searchParams.set("login", input.login);
  return url.toString();
}

export async function exchangeGitHubAppCode(input: {
  config: GitHubAppOAuthConfig;
  code: string;
  codeVerifier: string;
  fetchImpl?: typeof fetch;
}): Promise<GitHubUserAccessToken> {
  if (!input.code || !input.codeVerifier) {
    throw new Error("GitHub authorization code and PKCE verifier are required.");
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl(GITHUB_TOKEN_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: input.config.clientId,
      client_secret: input.config.clientSecret,
      code: input.code,
      redirect_uri: input.config.redirectUri,
      code_verifier: input.codeVerifier,
    }),
  });

  const payload = await response.json() as Partial<GitHubUserAccessToken> & {
    error?: string;
    error_description?: string;
  };
  if (!response.ok || payload.error || !payload.access_token) {
    const reason = payload.error_description ?? payload.error ?? `HTTP ${response.status}`;
    throw new Error(`GitHub token exchange failed: ${reason}`);
  }
  return payload as GitHubUserAccessToken;
}

export async function getGitHubUser(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GitHubUser> {
  if (!accessToken) throw new Error("A GitHub user access token is required.");
  const response = await fetchImpl(`${GITHUB_API_URL}/user`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${accessToken}`,
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub user lookup failed: HTTP ${response.status}`);
  }
  const user = await response.json() as Partial<GitHubUser>;
  if (!Number.isSafeInteger(user.id) || typeof user.login !== "string" || !user.login) {
    throw new Error("GitHub returned an invalid user profile.");
  }
  return user as GitHubUser;
}
