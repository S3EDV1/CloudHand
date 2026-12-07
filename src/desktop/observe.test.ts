import assert from "node:assert/strict";
import test from "node:test";
import { observeDesktop } from "./observe.js";

test("observation returns a real captured image and metadata without uploading when vision is disabled", async () => {
  const previous = process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
  delete process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
  const screenshot = Buffer.from("test-png");
  try {
    const result = await observeDesktop({
      captureDesktopScreenshotAndSize: async () => ({
        screenshot,
        size: { width: 1365, height: 900 },
      }),
    });
    assert.equal(result.screenshot, screenshot);
    assert.equal(result.size.width, 1365);
    assert.equal(result.size.height, 900);
    assert.ok(Number.isFinite(Date.parse(result.capturedAt)));
    assert.match(result.notice ?? "", /vision analysis was not run/);
    assert.equal(result.analysis, undefined);
  } finally {
    if (previous === undefined) delete process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
    else process.env.MOUSECLICK_ENABLE_CLOUD_VISION = previous;
  }
});
