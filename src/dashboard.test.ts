import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Script } from "node:vm";
import test from "node:test";

const dashboardRoot = resolve(process.cwd(), "dashboard");
const html = readFileSync(resolve(dashboardRoot, "index.html"), "utf8");
const css = readFileSync(resolve(dashboardRoot, "styles.css"), "utf8");
const clientScript = readFileSync(resolve(dashboardRoot, "app.js"), "utf8");

test("dashboard static entry point references its local assets and key controls", () => {
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.match(html, /id="workspace-rows"/);
  assert.match(html, /id="create-form"/);
  assert.match(html, /id="language-select"/);
  assert.match(css, /@media \(max-width: 680px\)/);
});

test("dashboard browser script has valid JavaScript syntax", () => {
  assert.doesNotThrow(() => new Script(clientScript, { filename: "dashboard/app.js" }));
});

test("dashboard supports all five required interface languages", () => {
  for (const locale of ["ar", "en", "zh", "nl", "ja"]) {
    assert.match(clientScript, new RegExp("\\b" + locale + ": \\{"));
    assert.match(html, new RegExp('<option value="' + locale + '"'));
  }
});

test("dashboard renders dynamic GitHub data through text nodes, not HTML injection sinks", () => {
  assert.doesNotMatch(clientScript, /\.innerHTML\s*=|insertAdjacentHTML\s*\(/);
  assert.match(clientScript, /\.textContent\s*=/);
});
