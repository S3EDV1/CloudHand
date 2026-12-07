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

test("rejects local and private IPv4 destinations, including normalized shorthand forms", () => {
  for (const url of [
    "http://localhost",
    "http://printer.local",
    "http://127.0.0.1",
    "http://127.1",
    "http://10.0.0.8",
    "http://192.168.1.1",
    "http://169.254.169.254",
    "http://172.16.0.1",
    "http://100.64.0.1",
    "http://198.18.0.1",
    "http://metadata.google.internal",
  ]) {
    assert.throws(() => validateBrowserUrl(url), /blocked/);
  }
});

test("rejects unsafe IPv6 destinations", () => {
  for (const url of [
    "http://[::]",
    "http://[::1]",
    "http://[fc00::1]",
    "http://[fd12:3456::1]",
    "http://[fe80::1]",
    "http://[fec0::1]",
    "http://[ff02::1]",
    "http://[::ffff:127.0.0.1]",
    "http://[::ffff:7f00:1]",
    "http://[::127.0.0.1]",
  ]) {
    assert.throws(() => validateBrowserUrl(url), /blocked/, url);
  }
});

test("allows public IPv6 destinations", () => {
  assert.equal(validateBrowserUrl("https://[2606:4700:4700::1111]").hostname, "[2606:4700:4700::1111]");
});

test("rejects URLs with embedded credentials", () => {
  assert.throws(() => validateBrowserUrl("https://user:pass@example.com"), /credentials/);
});
