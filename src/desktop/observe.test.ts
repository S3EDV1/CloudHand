import assert from "node:assert/strict";
import test from "node:test";
import { observeDesktop } from "./observe.js";

test("observation reports that vision is disabled without uploading screenshots", async () => {
  const previous = process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
  delete process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
  try {
    await assert.rejects(
      observeDesktop(),
      /DISPLAY is not set/,
    );
  } finally {
    if (previous === undefined) delete process.env.MOUSECLICK_ENABLE_CLOUD_VISION;
    else process.env.MOUSECLICK_ENABLE_CLOUD_VISION = previous;
  }
});
