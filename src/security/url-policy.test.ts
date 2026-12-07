import assert from "node:assert/strict";
import test from "node:test";
import { validateBrowserUrl } from "./url-policy.js";

test("accepts public HTTPS and HTTP URLs", () => {
  assert.equal(validateBrowserUrl("https://example.com").hostname, "example.com");
  assert.equal(validateBrowserUrl("http://example.org/path").pathname, "/path");
});

test("rejects non-web protocols", () => {
  assert.throws(() => validateBrowserUrl("file:///etc/passwd"), /Only http and https/);
  assert.throws(() => validateBrowserUrl("javascript:alert(1)"), /Invalid URL|Only http and https/);
});

test("rejects local and private network destinations", () => {
  for (const url of [
    "http://localhost",
    "http://printer.local",
    "http://127.0.0.1",
    "http://10.0.0.8",
    "http://192.168.1.1",
    "http://169.254.169.254",
    "http://172.16.0.1",
    "http://metadata.google.internal",
  ]) {
    assert.throws(() => validateBrowserUrl(url), /blocked/);
  }
});

test("rejects URLs with embedded credentials", () => {
  assert.throws(() => validateBrowserUrl("https://user:pass@example.com"), /credentials/);
});
