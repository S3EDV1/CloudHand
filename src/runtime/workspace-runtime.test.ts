import assert from "node:assert/strict";
import test from "node:test";
import {
  WorkspaceRuntime,
  WorkspaceRuntimeRegistry,
  type WorkspaceRuntimeIdentity,
} from "./workspace-runtime.js";

function createRuntimeFactory() {
  let nextDisplay = 100;
  return (identity: { userId: string; workspaceId: string }) =>
    new WorkspaceRuntime({ ...identity, display: () => `:${nextDisplay++}` });
}

test("workspace runtimes keep identity and mutable state separate", async () => {
  const first = new WorkspaceRuntime({ userId: "user-a", workspaceId: "workspace-1", display: ":1" });
  const second = new WorkspaceRuntime({ userId: "user-b", workspaceId: "workspace-1", display: ":2" });
  const third = new WorkspaceRuntime({ userId: "user-a", workspaceId: "workspace-2", display: ":3" });

  assert.notEqual(first.queue, second.queue);
  assert.notEqual(first.queue, third.queue);
  assert.notEqual(first.browser, second.browser);
  assert.notEqual(first.desktop, second.desktop);
  assert.deepEqual(first.identity, { userId: "user-a", workspaceId: "workspace-1" });
  assert.deepEqual(second.identity, { userId: "user-b", workspaceId: "workspace-1" });

  await first.close();
  assert.equal(first.isClosed, true);
  assert.equal(second.isClosed, false);
  assert.equal(third.isClosed, false);
  await Promise.all([second.close(), third.close()]);
});

test("registry reuses only the exact user/workspace pair", async () => {
  const registry = new WorkspaceRuntimeRegistry({ createRuntime: createRuntimeFactory() });
  const first = registry.getOrCreate({ userId: "user-a", workspaceId: "workspace-1" });
  const same = registry.getOrCreate({ userId: "user-a", workspaceId: "workspace-1" });
  const otherUser = registry.getOrCreate({ userId: "user-b", workspaceId: "workspace-1" });

  assert.equal(first, same);
  assert.notEqual(first, otherUser);
  assert.equal(registry.activeCount, 2);

  await registry.closeAll();
  assert.equal(registry.activeCount, 0);
});

test("registry fails closed at its active runtime limit", async () => {
  const registry = new WorkspaceRuntimeRegistry({ maxActiveRuntimes: 1, createRuntime: createRuntimeFactory() });
  registry.getOrCreate({ userId: "user-a", workspaceId: "workspace-1" });
  assert.throws(
    () => registry.getOrCreate({ userId: "user-a", workspaceId: "workspace-2" }),
    /maximum active workspace runtimes/i,
  );
  await registry.closeAll();
});

test("closing a user removes only that user's workspaces", async () => {
  const registry = new WorkspaceRuntimeRegistry({ maxActiveRuntimes: 3, createRuntime: createRuntimeFactory() });
  const first = registry.getOrCreate({ userId: "user-a", workspaceId: "workspace-1" });
  const second = registry.getOrCreate({ userId: "user-a", workspaceId: "workspace-2" });
  const other = registry.getOrCreate({ userId: "user-b", workspaceId: "workspace-1" });

  assert.equal(await registry.closeUser("user-a"), 2);
  assert.equal(first.isClosed, true);
  assert.equal(second.isClosed, true);
  assert.equal(other.isClosed, false);
  assert.equal(registry.get({ userId: "user-b", workspaceId: "workspace-1" }), other);
  await registry.closeAll();
});

test("registry binds each workspace to a stable, distinct desktop display", async () => {
  let nextDisplay = 600;
  const usedDisplays: string[] = [];
  const registry = new WorkspaceRuntimeRegistry({
    createRuntime: (identity) => new WorkspaceRuntime({
      ...identity,
      display: () => `:${nextDisplay++}`,
      desktop: {
        runCommand: async (_command, _args, display) => {
          usedDisplays.push(display);
          return { stdout: "1024 768\\n", stderr: "" };
        },
      },
    }),
  });

  const first = registry.getOrCreate({ userId: "user-a", workspaceId: "workspace-a" });
  const second = registry.getOrCreate({ userId: "user-b", workspaceId: "workspace-b" });
  await first.desktop.getDesktopSize();
  await second.desktop.getDesktopSize();
  await first.desktop.getDesktopSize();

  assert.deepEqual(usedDisplays, [":600", ":601", ":600"]);
  await registry.closeAll();
});

test("runtime rejects blank identities and registry rejects mismatched factory identity", async () => {
  assert.throws(() => new WorkspaceRuntime({ userId: " ", workspaceId: "workspace", display: ":test" }), /userId/i);
  assert.throws(() => new WorkspaceRuntime({ userId: "user", workspaceId: " ", display: ":test" }), /workspaceId/i);

  const registry = new WorkspaceRuntimeRegistry({
    createRuntime: (_identity: WorkspaceRuntimeIdentity) =>
      new WorkspaceRuntime({ userId: "different-user", workspaceId: "workspace-1", display: ":9" }),
  });
  assert.throws(
    () => registry.getOrCreate({ userId: "user-a", workspaceId: "workspace-1" }),
    /mismatched identity/i,
  );
  await registry.closeAll();
});
