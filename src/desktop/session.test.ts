import assert from "node:assert/strict";
import { after, test } from "node:test";
import { DesktopSession } from "./desktop-session.js";
import { OperationQueue } from "../shared/operation-queue.js";

const queue = new OperationQueue();
const desktop = new DesktopSession(queue);
after(async () => queue.close());

test("desktop pointer and screenshot work when a virtual display is available", {
  skip: !process.env.DISPLAY,
}, async () => {
  const size = await desktop.getDesktopSize();
  assert.ok(size.width > 0);
  assert.ok(size.height > 0);

  await desktop.moveMouse(10, 10);
  const image = await desktop.captureDesktopScreenshot();
  assert.ok(image.length > 100);
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
});
