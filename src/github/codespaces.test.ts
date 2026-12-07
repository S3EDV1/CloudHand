import assert from "node:assert/strict";
import test from "node:test";
import {
  createCodespace,
  deleteCodespace,
  listCodespaces,
  startCodespace,
  stopCodespace,
} from "./codespaces.js";

test("list Codespaces requests the authenticated user's resources", async () => {
  let requestedUrl = "";
  let authorization = "";
  const result = await listCodespaces("account-token", {
    fetchImpl: async (input, init) => {
      requestedUrl = String(input);
      authorization = new Headers(init?.headers).get("Authorization") ?? "";
      return new Response(JSON.stringify({ codespaces: [{ id: 1, name: "warm-river", state: "Available" }] }), { status: 200 });
    },
  });
  assert.match(requestedUrl, /\/user\/codespaces\?page=1&per_page=100$/);
  assert.equal(authorization, "Bearer account-token");
  assert.equal(result[0]?.name, "warm-river");
});

test("create Codespace sends repository and selected options", async () => {
  let body: Record<string, unknown> | undefined;
  const result = await createCodespace("account-token", {
    repositoryId: 456,
    ref: "main",
    machine: "basicLinux32gb",
    displayName: "MouseClick workspace",
    idleTimeoutMinutes: 30,
  }, {
    fetchImpl: async (_input, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ id: 7, name: "new-space", state: "Queued" }), { status: 201 });
    },
  });
  assert.deepEqual(body, {
    repository_id: 456,
    ref: "main",
    machine: "basicLinux32gb",
    display_name: "MouseClick workspace",
    idle_timeout_minutes: 30,
  });
  assert.equal(result.state, "Queued");
});

test("create Codespace rejects invalid repository IDs and idle timeout", async () => {
  await assert.rejects(() => createCodespace("token", { repositoryId: 0 }, { fetchImpl: fetch }), /repositoryId/);
  await assert.rejects(() => createCodespace("token", {
    repositoryId: 1,
    idleTimeoutMinutes: 2,
  }, { fetchImpl: fetch }), /idleTimeoutMinutes/);
});

test("start, stop, and delete validate Codespace names and use correct methods", async () => {
  const calls: Array<{ url: string; method: string }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), method: init?.method ?? "GET" });
    if (init?.method === "DELETE") return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ id: 1, name: "warm-river", state: "Available" }), { status: 200 });
  };
  await startCodespace("token", "warm-river", { fetchImpl });
  await stopCodespace("token", "warm-river", { fetchImpl });
  await deleteCodespace("token", "warm-river", { fetchImpl });
  assert.deepEqual(calls.map((call) => call.method), ["POST", "POST", "DELETE"]);
  await assert.rejects(() => stopCodespace("token", "bad/name", { fetchImpl }), /Invalid Codespace name/);
});

test("API errors expose status and provider message", async () => {
  await assert.rejects(() => listCodespaces("token", {
    fetchImpl: async () => new Response(JSON.stringify({ message: "Resource not accessible" }), { status: 403 }),
  }), /HTTP 403 - Resource not accessible/);
});
