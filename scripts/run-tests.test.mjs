import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { findTestFiles } from "./run-tests.mjs";

test("test discovery is recursive, deterministic, and platform-independent", async () => {
  const root = await mkdtemp(join(tmpdir(), "mouseclick-test-discovery-"));
  try {
    await mkdir(join(root, "src", "nested"), { recursive: true });
    await mkdir(join(root, "worker", "src"), { recursive: true });
    await mkdir(join(root, "scripts"), { recursive: true });
    await writeFile(join(root, "src", "nested", "z.test.ts"), "");
    await writeFile(join(root, "src", "a.test.ts"), "");
    await writeFile(join(root, "worker", "src", "control.test.ts"), "");
    await writeFile(join(root, "scripts", "runner.test.mjs"), "");
    await writeFile(join(root, "src", "not-a-test.ts"), "");

    const files = await findTestFiles(["src", "worker/src", "scripts"], root);
    assert.deepEqual(files, [
      "scripts/runner.test.mjs",
      "src/a.test.ts",
      "src/nested/z.test.ts",
      "worker/src/control.test.ts",
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("test discovery ignores missing roots and returns an empty list when none exist", async () => {
  const root = await mkdtemp(join(tmpdir(), "mouseclick-test-discovery-empty-"));
  try {
    assert.deepEqual(await findTestFiles(["missing"], root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
