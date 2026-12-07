import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import { OperationQueue } from "../shared/operation-queue.js";
import { DesktopSession, type DesktopCommandRunner } from "./desktop-session.js";

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function createRunner(events: string[] = []): DesktopCommandRunner {
  return async (command, args, display) => {
    events.push(`${display}:${command}:${args[0] ?? ""}`);
    if (command === "xdotool" && args[0] === "getdisplaygeometry") {
      return { stdout: "800 600\n", stderr: "" };
    }
    if (command === "scrot") {
      const path = args[1];
      if (path) await writeFile(path, png);
    }
    return { stdout: "", stderr: "" };
  };
}

test("desktop sessions use their own display and queue", async () => {
  const events: string[] = [];
  const first = new DesktopSession(new OperationQueue(), { display: ":1", runCommand: createRunner(events) });
  const second = new DesktopSession(new OperationQueue(), { display: ":2", runCommand: createRunner(events) });

  assert.deepEqual(await first.getDesktopSize(), { width: 800, height: 600 });
  assert.deepEqual(await second.getDesktopSize(), { width: 800, height: 600 });
  await first.moveMouse(799, 599);
  await assert.rejects(first.moveMouse(800, 600), /desktop bounds/i);

  assert.ok(events.some((event) => event.startsWith(":1:")));
  assert.ok(events.some((event) => event.startsWith(":2:")));
});

test("desktop screenshot and dimensions are captured atomically in one workspace queue", async () => {
  const events: string[] = [];
  let releaseScreenshot!: () => void;
  let markScreenshotStarted!: () => void;
  const screenshotGate = new Promise<void>((resolve) => {
    releaseScreenshot = resolve;
  });
  const screenshotStarted = new Promise<void>((resolve) => {
    markScreenshotStarted = resolve;
  });

  const runner: DesktopCommandRunner = async (command, args, display) => {
    events.push(`${command}:${args[0] ?? ""}:start`);
    if (command === "scrot") markScreenshotStarted();
    if (command === "scrot") {
      await screenshotGate;
      const path = args[1];
      if (path) await writeFile(path, png);
    }
    events.push(`${command}:${args[0] ?? ""}:end`);
    if (command === "xdotool" && args[0] === "getdisplaygeometry") {
      return { stdout: "800 600\n", stderr: "" };
    }
    return { stdout: "", stderr: "" };
  };

  const queue = new OperationQueue();
  const desktop = new DesktopSession(queue, { display: ":7", runCommand: runner });
  const capture = desktop.captureDesktopScreenshotAndSize();
  const move = desktop.moveMouse(10, 10);
  await screenshotStarted;

  assert.deepEqual(events, ["scrot:-o:start"]);
  releaseScreenshot();
  const result = await capture;
  await move;

  assert.deepEqual(result.size, { width: 800, height: 600 });
  assert.deepEqual(result.screenshot, png);
  assert.deepEqual(events, [
    "scrot:-o:start",
    "scrot:-o:end",
    "xdotool:getdisplaygeometry:start",
    "xdotool:getdisplaygeometry:end",
    "xdotool:getdisplaygeometry:start",
    "xdotool:getdisplaygeometry:end",
    "xdotool:mousemove:start",
    "xdotool:mousemove:end",
  ]);
  await queue.close();
});
