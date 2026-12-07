import assert from "node:assert/strict";
import test from "node:test";
import { withOperationLock } from "./operation-lock.js";

test("runs operations in queue order", async () => {
  const events: string[] = [];
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const first = withOperationLock(async () => {
    events.push("first:start");
    await firstGate;
    events.push("first:end");
    return "first";
  });

  const second = withOperationLock(async () => {
    events.push("second");
    return "second";
  });

  await Promise.resolve();
  assert.deepEqual(events, ["first:start"]);

  releaseFirst();
  assert.deepEqual(await Promise.all([first, second]), ["first", "second"]);
  assert.deepEqual(events, ["first:start", "first:end", "second"]);
});

test("releases the lock after an operation fails", async () => {
  await assert.rejects(
    withOperationLock(async () => {
      throw new Error("expected failure");
    }),
    /expected failure/,
  );

  const result = await withOperationLock(async () => "recovered");
  assert.equal(result, "recovered");
});
