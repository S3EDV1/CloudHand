import assert from "node:assert/strict";
import test from "node:test";
import { captureDesktopScreenshot, getDesktopSize, moveMouse } from "./session.js";

test("desktop pointer and screenshot work when a virtual display is available", {
  skip: !process.env.DISPLAY,
}, async () => {
  const size = await getDesktopSize();
  assert.ok(size.width > 0);
  assert.ok(size.height > 0);

  await moveMouse(10, 10);
  const image = await captureDesktopScreenshot();
  assert.ok(image.length > 100);
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
});
