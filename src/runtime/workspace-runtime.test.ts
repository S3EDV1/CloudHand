import assert from "node:assert/strict";
import test from "node:test";
import type { Browser } from "playwright";
import {
  WorkspaceRuntime,
  WorkspaceRuntimeRegistry,
} from "./workspace-runtime.js";

function createRuntimeFactory() {
  let nextDisplay = 100;
  return (identity: { workspaceId: string }) =>
    new WorkspaceRuntime({ ...identity, display: () => `:${nextDisplay++}` });
}

test("workspace runtimes keep their browser, desktop, queue, and identity separate", async () => {
  const first = new WorkspaceRuntime({ workspaceId: "workspace-1", display: ":1" });
  const second = new WorkspaceRuntime({ workspaceId: "workspace-2", display: ":2" });

  assert.notEqual(first.queue, second.queue);
  assert.notEqual(first.browser, second.browser);
  assert.notEqual(first.desktop, second.desktop);
  assert.deepEqual(first.identity, { workspaceId: "workspace-1" });
  assert.deepEqual(second.identity, { workspaceId: "workspace-2" });

  await first.close();
  assert.equal(first.isClosed, true);
  assert.equal(second.isClosed, false);
  await second.close();
});

test("browser and desktop adapters use one memoized workspace display", async () => {
  let displayCalls = 0;
  let browserDisplay: string | undefined;
  let desktopDisplay: string | undefined;
  const page = {
    isClosed: () => false,
    setDefaultTimeout: () => undefined,
    url: () => "about:blank",
    title: async () => "workspace",
  };
  const context = {
    route: async () => undefined,
    newPage: async () => page,
  };
  const browser = {
    isConnected: () => true,
    newContext: async () => context,
    close: async () => undefined,
  } as unknown as Browser;

  const runtime = new WorkspaceRuntime({
    workspaceId: "workspace-display",
    display: () => {
      displayCalls += 1;
      return ":888";
    },
    browser: {
      launchBrowser: async (display) => {
        browserDisplay = display;
        return browser;
      },
    },
    desktop: {
      runCommand: async (_command, _args, display) => {
        desktopDisplay = display;
        return { stdout: "1280 720\n", stderr: "" };
      },
    },
  });

  await runtime.browser.readPageState();
  await runtime.desktop.getDesktopSize();
  assert.equal(browserDisplay, ":888");
  assert.equal(desktopDisplay, ":888");
  assert.equal(displayCalls, 1);
  await runtime.close();
});

test("runtime waits for in-flight work before closing its provisioned display exactly once", async () => {
  const events: string[] = [];
  let releaseOperation!: () => void;
  const gate = new Promise<void>((resolve) => { releaseOperation = resolve; });
  const runtime = new WorkspaceRuntime({
    workspaceId: "workspace-cleanup",
    display: ":888",
    closeDisplay: async () => { events.push("display:close"); },
  });

  const operation = runtime.queue.run(async () => {
    events.push("operation:start");
    await gate;
    events.push("operation:end");
  });
  await Promise.resolve();
  const closing = runtime.close();
  assert.deepEqual(events, ["operation:start"]);

  releaseOperation();
  await operation;
  await closing;
  await runtime.close();
  assert.deepEqual(events, ["operation:start", "operation:end", "display:close"]);
});

test("runtime retries display resolution until the virtual desktop is ready", async () => {
  let display: string | undefined;
  const runtime = new WorkspaceRuntime({
    workspaceId: "workspace-a",
    display: () => display,
    desktop: {
      runCommand: async (_command, _args, activeDisplay) => ({
        stdout: activeDisplay === ":777" ? "1280 720\n" : "",
        stderr: "",
      }),
    },
  });

  await assert.rejects(runtime.desktop.getDesktopSize(), /DISPLAY is not set/i);
  display = ":777";
  assert.deepEqual(await runtime.desktop.getDesktopSize(), { width: 1280, height: 720 });
  await runtime.close();
});

test("registry reuses one runtime for the same workspace", async () => {
  const registry = new WorkspaceRuntimeRegistry({ createRuntime: createRuntimeFactory() });
  const first = registry.getOrCreate({ workspaceId: "workspace-1" });
  const same = registry.getOrCreate({ workspaceId: "workspace-1" });
  const other = registry.getOrCreate({ workspaceId: "workspace-2" });

  assert.equal(first, same);
  assert.notEqual(first, other);
  assert.equal(registry.activeCount, 2);

  await registry.closeAll();
  assert.equal(registry.activeCount, 0);
});

test("separate workspace runtimes use distinct stable X11 displays", async () => {
  let nextDisplay = 700;
  const usedDisplays: string[] = [];
  const registry = new WorkspaceRuntimeRegistry({
    createRuntime: (identity) => new WorkspaceRuntime({
      ...identity,
      display: () => `:${nextDisplay++}`,
      desktop: {
        runCommand: async (_command, _args, display) => {
          usedDisplays.push(display);
          return { stdout: "1024 768\n", stderr: "" };
        },
      },
    }),
  });

  const first = registry.getOrCreate({ workspaceId: "workspace-display-a" });
  const second = registry.getOrCreate({ workspaceId: "workspace-display-b" });
  await first.desktop.getDesktopSize();
  await second.desktop.getDesktopSize();
  await first.desktop.getDesktopSize();

  assert.deepEqual(usedDisplays, [":700", ":701", ":700"]);
  await registry.closeAll();
});

test("registry fails closed at its active runtime limit", async () => {
  const registry = new WorkspaceRuntimeRegistry({
    maxActiveRuntimes: 1,
    createRuntime: createRuntimeFactory(),
  });
  registry.getOrCreate({ workspaceId: "workspace-1" });
  assert.throws(
    () => registry.getOrCreate({ workspaceId: "workspace-2" }),
    /maximum active workspace runtimes/i,
  );
  await registry.closeAll();
});

test("closing a workspace runtime does not affect another workspace", async () => {
  const registry = new WorkspaceRuntimeRegistry({
    maxActiveRuntimes: 2,
    createRuntime: createRuntimeFactory(),
  });
  const first = registry.getOrCreate({ workspaceId: "workspace-1" });
  const second = registry.getOrCreate({ workspaceId: "workspace-2" });

  assert.equal(await registry.close({ workspaceId: "workspace-1" }), true);
  assert.equal(first.isClosed, true);
  assert.equal(second.isClosed, false);
  assert.equal(registry.get({ workspaceId: "workspace-1" }), undefined);
  assert.equal(registry.get({ workspaceId: "workspace-2" }), second);
  await registry.closeAll();
});

test("closed workspace runtime is recreated instead of reused", async () => {
  const registry = new WorkspaceRuntimeRegistry({ createRuntime: createRuntimeFactory() });
  const first = registry.getOrCreate({ workspaceId: "workspace-1" });
  await first.close();
  const recreated = registry.getOrCreate({ workspaceId: "workspace-1" });
  assert.notEqual(first, recreated);
  await registry.closeAll();
});

test("registry blocks replacement until the previous workspace display has fully closed", async () => {
  let releaseCleanup!: () => void;
  let markCleanupStarted!: () => void;
  const cleanupGate = new Promise<void>((resolve) => { releaseCleanup = resolve; });
  const cleanupStarted = new Promise<void>((resolve) => { markCleanupStarted = resolve; });
  let factoryCalls = 0;
  const registry = new WorkspaceRuntimeRegistry({
    createRuntime: (identity) => {
      factoryCalls += 1;
      return new WorkspaceRuntime({
        ...identity,
        display: ":700",
        closeDisplay: async () => {
          markCleanupStarted();
          await cleanupGate;
        },
      });
    },
  });

  const first = registry.getOrCreate({ workspaceId: "workspace-race" });
  const closing = registry.close({ workspaceId: "workspace-race" });
  await cleanupStarted;
  assert.throws(
    () => registry.getOrCreate({ workspaceId: "workspace-race" }),
    /runtime is closing/i,
  );
  assert.equal(registry.activeCount, 1);

  releaseCleanup();
  assert.equal(await closing, true);
  const replacement = registry.getOrCreate({ workspaceId: "workspace-race" });
  assert.notEqual(first, replacement);
  assert.equal(factoryCalls, 2);
  await registry.closeAll();
});

test("registry fails closed when workspace display cleanup fails", async () => {
  const registry = new WorkspaceRuntimeRegistry({
    createRuntime: (identity) => new WorkspaceRuntime({
      ...identity,
      display: ":701",
      closeDisplay: async () => { throw new Error("display cleanup failed"); },
    }),
  });
  const runtime = registry.getOrCreate({ workspaceId: "workspace-cleanup-failed" });

  await assert.rejects(
    registry.close({ workspaceId: "workspace-cleanup-failed" }),
    /display cleanup failed/i,
  );
  assert.equal(runtime.isClosed, false);
  assert.equal(runtime.isClosing, true);
  assert.equal(registry.activeCount, 1);
  assert.throws(
    () => registry.getOrCreate({ workspaceId: "workspace-cleanup-failed" }),
    /runtime is closing/i,
  );
});

test("runtime rejects blank workspace identities and registry rejects mismatched factory identity", async () => {
  assert.throws(() => new WorkspaceRuntime({ workspaceId: " ", display: ":test" }), /workspaceId/i);

  const registry = new WorkspaceRuntimeRegistry({
    createRuntime: () => new WorkspaceRuntime({ workspaceId: "different-workspace", display: ":9" }),
  });
  assert.throws(
    () => registry.getOrCreate({ workspaceId: "workspace-1" }),
    /mismatched identity/i,
  );
  await registry.closeAll();
});
