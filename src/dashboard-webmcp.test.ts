import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import test from "node:test";

type TestTool = {
  name: string;
  execute: (input: Record<string, never>) => Promise<unknown>;
};

const source = readFileSync(resolve(process.cwd(), "dashboard/webmcp.js"), "utf8");

function createHarness(supported = true, supportsWaitForToolsUntil = false, legacyNavigatorApi = false) {
  const registered = new Map<string, TestTool>();
  const readinessPromises: Promise<unknown>[] = [];
  const warnings: unknown[][] = [];
  const modelContext = supported
    ? {
        registerTool(tool: TestTool, options: { signal?: AbortSignal } = {}) {
          if (options.signal?.aborted) throw new Error("Registration was aborted");
          registered.set(tool.name, tool);
          options.signal?.addEventListener("abort", () => registered.delete(tool.name), { once: true });
          return Promise.resolve();
        },
        ...(supportsWaitForToolsUntil ? {
          waitForToolsUntil(promise: Promise<unknown>) {
            readinessPromises.push(promise);
          },
        } : {}),
      }
    : undefined;
  const window = {} as { MouseClickWebMCP: { sync: (snapshot: { mode: string; userId?: string; accounts: unknown[]; workspaces: unknown[]; validateSession?: (expectedUserId: string) => Promise<boolean> }) => void } };
  runInNewContext(source, {
    window,
    document: { modelContext: legacyNavigatorApi ? undefined : modelContext },
    navigator: { modelContext: legacyNavigatorApi ? modelContext : undefined },
    AbortController,
    console: { warn: (...args: unknown[]) => warnings.push(args) },
  });
  return { sync: window.MouseClickWebMCP.sync, registered, warnings, readinessPromises };
}

test("dashboard WebMCP registers read-only tools only for authenticated live data", async () => {
  const harness = createHarness();
  harness.sync({
    mode: "live",
    userId: "user-1",
    validateSession: async (expectedUserId) => expectedUserId === "user-1",
    accounts: [
      { id: "gh-1", login: "owner", primary: true, accessToken: "must-not-leak" },
      { id: "gh-2", login: "linked", primary: false, refreshToken: "must-not-leak" },
    ],
    workspaces: [
      {
        id: "ws-1",
        name: "project-space",
        repository: { full_name: "owner/project" },
        state: "Available",
        last_used_at: "2026-12-07T10:00:00.000Z",
        token: "must-not-leak",
      },
    ],
  });

  assert.deepEqual([...harness.registered.keys()].sort(), [
    "mouseclick_get_overview",
    "mouseclick_list_github_accounts",
    "mouseclick_list_workspaces",
  ]);

  const accountsTool = harness.registered.get("mouseclick_list_github_accounts");
  if (!accountsTool) throw new Error("GitHub accounts WebMCP tool was not registered");
  const accounts = await accountsTool.execute({});
  assert.deepEqual(JSON.parse(JSON.stringify(accounts)), [{ id: "gh-1", login: "owner", primary: true }, { id: "gh-2", login: "linked", primary: false }]);
  assert.equal(JSON.stringify(accounts).includes("must-not-leak"), false);

  const workspacesTool = harness.registered.get("mouseclick_list_workspaces");
  if (!workspacesTool) throw new Error("Workspace WebMCP tool was not registered");
  const workspaces = await workspacesTool.execute({});
  assert.deepEqual(JSON.parse(JSON.stringify(workspaces)), [{
    id: "ws-1",
    name: "project-space",
    repository: "owner/project",
    state: "Available",
    lastUsedAt: "2026-12-07T10:00:00.000Z",
  }]);
  assert.equal(JSON.stringify(workspaces).includes("must-not-leak"), false);

  const overviewTool = harness.registered.get("mouseclick_get_overview");
  if (!overviewTool) throw new Error("Overview WebMCP tool was not registered");
  const overview = await overviewTool.execute({});
  assert.deepEqual(JSON.parse(JSON.stringify(overview)), { accounts: 2, workspaces: 1, running: 1, stopped: 0 });
});

test("dashboard signals pending tool registrations when waitForToolsUntil is supported", async () => {
  const harness = createHarness(true, true);
  harness.sync({
    mode: "live",
    userId: "user-1",
    validateSession: async () => true,
    accounts: [],
    workspaces: [],
  });

  assert.equal(harness.readinessPromises.length, 1);
  await Promise.all(harness.readinessPromises);
  assert.equal(harness.registered.size, 3);
});

test("dashboard WebMCP supports the legacy navigator API when document.modelContext is unavailable", () => {
  const harness = createHarness(true, false, true);
  harness.sync({
    mode: "live",
    userId: "user-1",
    validateSession: async () => true,
    accounts: [],
    workspaces: [],
  });
  assert.equal(harness.registered.size, 3);
});

test("dashboard WebMCP unregisters tools when live authentication is lost", () => {
  const harness = createHarness();
  harness.sync({ mode: "live", userId: "user-1", validateSession: async () => true, accounts: [{ id: "gh-1", login: "owner" }], workspaces: [] });
  assert.equal(harness.registered.size, 3);

  harness.sync({ mode: "auth", accounts: [], workspaces: [] });
  assert.equal(harness.registered.size, 0);
});

test("dashboard WebMCP never exposes demo or preview data", () => {
  const harness = createHarness();
  harness.sync({ mode: "demo", accounts: [{ id: "demo", login: "sample" }], workspaces: [{ id: "demo-ws" }] });
  harness.sync({ mode: "loading", accounts: [], workspaces: [] });
  assert.equal(harness.registered.size, 0);
});

test("dashboard WebMCP degrades safely when the browser API is unavailable", () => {
  const harness = createHarness(false);
  assert.doesNotThrow(() => harness.sync({ mode: "live", accounts: [], workspaces: [] }));
  assert.equal(harness.registered.size, 0);
});

test("dashboard WebMCP refuses to register without a user-bound session validator", () => {
  const harness = createHarness();
  harness.sync({ mode: "live", userId: "user-1", accounts: [{ id: "gh-1", login: "owner" }], workspaces: [] });
  assert.equal(harness.registered.size, 0);
});

test("dashboard WebMCP invalidates tools when the current user session changes", async () => {
  const harness = createHarness();
  harness.sync({
    mode: "live",
    userId: "user-1",
    validateSession: async () => false,
    accounts: [{ id: "gh-1", login: "owner" }],
    workspaces: [],
  });

  const tool = harness.registered.get("mouseclick_get_overview");
  if (!tool) throw new Error("Overview WebMCP tool was not registered");
  await assert.rejects(tool.execute({}), /authentication changed/i);
  assert.equal(harness.registered.size, 0);
});
