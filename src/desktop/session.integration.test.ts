import assert from "node:assert/strict";
import { execFile as execFileCallback, spawn } from "node:child_process";
import { promisify } from "node:util";
import { after, test } from "node:test";
import { DesktopSession } from "./desktop-session.js";
import { OperationQueue } from "../shared/operation-queue.js";

const queue = new OperationQueue();
const desktop = new DesktopSession(queue, { display: () => process.env.DISPLAY });
after(async () => queue.close());

const execFile = promisify(execFileCallback);
const hasDisplay = Boolean(process.env.DISPLAY);

async function waitForWindow(title: string): Promise<{ id: string; geometry: string }> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const { stdout } = await execFile("xdotool", ["search", "--name", `^${title}$`]);
      const id = stdout.trim().split(/\s+/)[0];
      if (id) {
        const result = await execFile("xdotool", ["getwindowgeometry", "--shell", id]);
        return { id, geometry: result.stdout };
      }
    } catch {
      // The test dialog may not have been mapped yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Timed out waiting for the desktop test window.");
}

function startDialog(title: string) {
  const child = spawn(
    "xmessage",
    ["-title", title, "-buttons", "Continue:0", "-default", "Continue", "-geometry", "500x200+10+10", "MouseClick desktop integration test"],
    { stdio: "ignore" },
  );
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
    child.once("error", () => resolve({ code: null, signal: null }));
  });
  return { child, exited };
}

async function waitForExit(
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>,
): Promise<number | null> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    const result = await Promise.race([
      exited,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Desktop test dialog did not close.")), 5_000);
      }),
    ]);
    return result.code;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

test("desktop pointer commands execute against X11", { skip: !hasDisplay }, async () => {
  assert.equal(await desktop.moveMouse(42, 57), "Mouse moved to 42,57.");
  assert.equal(await desktop.clickMouse(1), "Clicked mouse button 1.");
});

test("desktop keyboard input activates a real X11 dialog", { skip: !hasDisplay }, async () => {
  const title = "MouseClick desktop keyboard integration";
  const dialog = startDialog(title);
  try {
    const window = await waitForWindow(title);
    await execFile("xdotool", ["windowfocus", "--sync", window.id]);
    await desktop.pressDesktopKey("Return");
    assert.equal(await waitForExit(dialog.exited), 0);
  } finally {
    if (dialog.child.exitCode === null) dialog.child.kill();
  }
});

test("desktop pointer and screenshot work when a virtual display is available", {
  skip: !hasDisplay,
}, async () => {
  const size = await desktop.getDesktopSize();
  assert.ok(size.width > 0);
  assert.ok(size.height > 0);

  await desktop.moveMouse(10, 10);
  const image = await desktop.captureDesktopScreenshot();
  assert.ok(image.length > 100);
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
});
