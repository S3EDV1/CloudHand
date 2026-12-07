interface ConsentStatement {
  bind(...values: unknown[]): ConsentStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run<T = unknown>(): Promise<{ success?: boolean; meta?: { changes?: number } }>;
}
interface ConsentDatabase {
  prepare(query: string): ConsentStatement;
}

const CONSENT_HANDLE_MAX_LENGTH = 2048;

export async function recordConsentBinding(
  db: ConsentDatabase,
  handle: string,
  userId: string,
  nowSeconds: number,
): Promise<void> {
  if (!handle || handle.length > CONSENT_HANDLE_MAX_LENGTH) {
    throw new Error("OAuth consent handle is invalid.");
  }
  if (!userId || userId.length > 256 || userId !== userId.trim()) {
    throw new Error("OAuth consent user identity is invalid.");
  }
  if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 0) {
    throw new Error("OAuth consent timestamp is invalid.");
  }

  await db.prepare("DELETE FROM oauth_consent_bindings WHERE expires_at <= ?")
    .bind(nowSeconds).run();
  await db.prepare(
    "INSERT INTO oauth_consent_bindings (handle, user_id, expires_at) VALUES (?, ?, ?)",
  ).bind(handle, userId, nowSeconds + 600).run();
}

export async function consumeConsentBinding(
  db: ConsentDatabase,
  handle: string,
  userId: string,
  nowSeconds: number,
): Promise<boolean> {
  if (!handle || handle.length > CONSENT_HANDLE_MAX_LENGTH ||
      !userId || userId.length > 256 || userId !== userId.trim() ||
      !Number.isSafeInteger(nowSeconds) || nowSeconds < 0) {
    return false;
  }

  const consumed = await db.prepare(
    "DELETE FROM oauth_consent_bindings WHERE handle = ? AND user_id = ? AND expires_at > ? RETURNING handle",
  ).bind(handle, userId, nowSeconds).first<{ handle: string }>();
  return consumed?.handle === handle;
}

export async function discardConsentBinding(
  db: ConsentDatabase,
  handle: string,
): Promise<void> {
  if (!handle || handle.length > CONSENT_HANDLE_MAX_LENGTH) return;
  await db.prepare("DELETE FROM oauth_consent_bindings WHERE handle = ?")
    .bind(handle).run();
}
