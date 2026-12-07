import assert from "node:assert/strict";
import test from "node:test";
import {
  consumeConsentBinding,
  discardConsentBinding,
  recordConsentBinding,
} from "./consent-binding.js";

class MemoryConsentDatabase {
  readonly rows = new Map<string, { user_id: string; expires_at: number }>();

  prepare(query: string) {
    let values: unknown[] = [];
    const statement = {
      bind: (...args: unknown[]) => { values = args; return statement; },
      run: async () => {
        if (query.startsWith("DELETE FROM oauth_consent_bindings WHERE expires_at")) {
          const now = Number(values[0]);
          for (const [handle, row] of this.rows) {
            if (row.expires_at <= now) this.rows.delete(handle);
          }
        } else if (query.startsWith("DELETE FROM oauth_consent_bindings WHERE handle = ?")) {
          this.rows.delete(String(values[0]));
        } else if (query.startsWith("INSERT INTO oauth_consent_bindings")) {
          const handle = String(values[0]);
          if (this.rows.has(handle)) throw new Error("duplicate handle");
          this.rows.set(handle, { user_id: String(values[1]), expires_at: Number(values[2]) });
        }
        return { success: true, meta: { changes: 1 } };
      },
      first: async <T>() => {
        if (query.startsWith("DELETE FROM oauth_consent_bindings WHERE handle = ? AND user_id = ?")) {
          const handle = String(values[0]);
          const userId = String(values[1]);
          const now = Number(values[2]);
          const row = this.rows.get(handle);
          if (!row || row.user_id !== userId || row.expires_at <= now) return null;
          this.rows.delete(handle);
          return { handle } as T;
        }
        return null;
      },
    };
    return statement;
  }
}

test("consent handle can only be consumed by the user who opened consent", async () => {
  const db = new MemoryConsentDatabase();
  await recordConsentBinding(db as never, "handle-a", "user-a", 1000);

  assert.equal(await consumeConsentBinding(db as never, "handle-a", "user-b", 1001), false);
  assert.equal(db.rows.has("handle-a"), true);
  assert.equal(await consumeConsentBinding(db as never, "handle-a", "user-a", 1001), true);
  assert.equal(await consumeConsentBinding(db as never, "handle-a", "user-a", 1001), false);
});

test("expired consent handles cannot be consumed", async () => {
  const db = new MemoryConsentDatabase();
  await recordConsentBinding(db as never, "handle-expired", "user-a", 1000);
  assert.equal(await consumeConsentBinding(db as never, "handle-expired", "user-a", 1600), false);
});

test("recording a new consent removes expired bindings", async () => {
  const db = new MemoryConsentDatabase();
  await recordConsentBinding(db as never, "old", "user-a", 1000);
  await recordConsentBinding(db as never, "new", "user-b", 1600);
  assert.equal(db.rows.has("old"), false);
  assert.equal(db.rows.has("new"), true);
});

test("discard invalidates a consent handle", async () => {
  const db = new MemoryConsentDatabase();
  await recordConsentBinding(db as never, "handle-a", "user-a", 1000);
  await discardConsentBinding(db as never, "handle-a");
  assert.equal(await consumeConsentBinding(db as never, "handle-a", "user-a", 1001), false);
});

test("invalid handles and identities are rejected before storage writes", async () => {
  const db = new MemoryConsentDatabase();
  await assert.rejects(() => recordConsentBinding(db as never, "", "user-a", 1000));
  await assert.rejects(() => recordConsentBinding(db as never, "handle-a", " user-a", 1000));
  assert.equal(db.rows.size, 0);
});
