import assert from "node:assert/strict";
import test from "node:test";
import { OperationQueue } from "./operation-queue.js";

test("serializes operations in FIFO order within one workspace queue", async () => {
  const queue = new OperationQueue();
  const events: string[] = [];
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const first = queue.run(async () => {
    events.push("first:start");
    await firstGate;
    events.push("first:end");
    return "first";
  });
  const second = queue.run(async () => {
    events.push("second");
    return "second";
  });

  await Promise.resolve();
  assert.deepEqual(events, ["first:start"]);
  releaseFirst();
  assert.deepEqual(await Promise.all([first, second]), ["first", "second"]);
  assert.deepEqual(events, ["first:start", "first:end", "second"]);
  await queue.close();
});

test("releases the queue after an operation fails", async () => {
  const queue = new OperationQueue();
  await assert.rejects(queue.run(async () => {
    throw new Error("expected failure");
  }), /expected failure/);
  assert.equal(await queue.run(async () => "recovered"), "recovered");
  await queue.close();
});

test("separate workspace queues do not block one another", async () => {
  const firstQueue = new OperationQueue();
  const secondQueue = new OperationQueue();
  let releaseFirst!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  let firstFinished = false;

  const first = firstQueue.run(async () => {
    await gate;
    firstFinished = true;
  });
  await secondQueue.run(async () => "independent");
  assert.equal(firstFinished, false);

  releaseFirst();
  await first;
  assert.equal(firstFinished, true);
  await Promise.all([firstQueue.close(), secondQueue.close()]);
});

test("close waits for in-flight work, rejects queued/new work, and runs cleanup once", async () => {
  const queue = new OperationQueue();
  const events: string[] = [];
  let releaseFirst!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const first = queue.run(async () => {
    events.push("operation:start");
    await gate;
    events.push("operation:end");
  });
  await Promise.resolve();
  const queued = queue.run(async () => {
    events.push("queued:should-not-run");
  });
  let cleanupCount = 0;
  const closing = queue.close(async () => {
    cleanupCount += 1;
    events.push("cleanup");
  });

  assert.deepEqual(events, ["operation:start"]);
  releaseFirst();
  await first;
  await assert.rejects(queued, /closed/i);
  await closing;
  await queue.close();
  assert.equal(cleanupCount, 1);
  assert.deepEqual(events, ["operation:start", "operation:end", "cleanup"]);
  await assert.rejects(queue.run(async () => "nope"), /closed/i);
});
