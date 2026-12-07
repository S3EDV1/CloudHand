import assert from "node:assert/strict";
import test from "node:test";
import { observeDesktop } from "./observe.js";

test("observation returns the captured image without uploading it when vision is disabled", async () => {
  const previous = process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
  delete process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
  const screenshot = Buffer.from("test-png");
  try {
    const result = await observeDesktop(undefined, async () => screenshot);
    assert.equal(result.screenshot, screenshot);
    assert.match(result.notice ?? "", /vision analysis was not run/);
    assert.equal(result.analysis, undefined);
  } finally {
    if (previous === undefined) delete process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
    else process.env.MOUSECLICK_ENABLE_CLOUD_VISION = previous;
  }
});
