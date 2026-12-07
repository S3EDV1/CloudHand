import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Script } from "node:vm";
import test from "node:test";

const dashboardRoot = resolve(process.cwd(), "dashboard");
const html = readFileSync(resolve(dashboardRoot, "index.html"), "utf8");
const css = readFileSync(resolve(dashboardRoot, "styles.css"), "utf8");
const clientScript = readFileSync(resolve(dashboardRoot, "app.js"), "utf8");
const webmcpScript = readFileSync(resolve(dashboardRoot, "webmcp.js"), "utf8");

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

test("dashboard adapts navigation and workspace rows for tablet and phone widths", () => {
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.match(css, /@media \(max-width: 680px\)/);
  assert.match(css, /@media \(max-width: 380px\)/);
  assert.match(css, /\.workspace-table thead \{ display: none; \}/);
  assert.match(css, /\.workspace-table td::before/);
  assert.match(css, /#theme-toggle/);
  assert.match(css, /min-height: 44px/);
  assert.match(html, /aria-controls="sidebar" aria-expanded="false"/);
  assert.match(clientScript, /setAttribute\("aria-expanded", "false"\)/);
  for (const label of ["workspaceName", "repository", "status", "actions"]) {
    assert.ok(clientScript.includes('t("' + label + '")'), "missing responsive cell label: " + label);
  }
});


test("dashboard exposes working activity and session management views in every locale", () => {
  for (const id of ["activity-view", "settings-view", "activity-list", "session-list", "revoke-other-sessions"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.doesNotMatch(html, /class="soon-label"/);
  for (const endpoint of ["/api/activity", "/api/sessions", "/api/sessions/revoke-others"]) {
    assert.ok(clientScript.includes('api("' + endpoint + '"'), "missing dashboard API integration: " + endpoint);
  }
  assert.match(clientScript, /window\.confirm\(t\("revokeConfirm"\)\)/);
  assert.match(clientScript, /managementTranslations\s*=\s*\{/);
  for (const locale of ["ar", "en", "zh", "nl", "ja"]) {
    assert.match(clientScript, new RegExp("\\b" + locale + ": \\{"));
  }
});

test("dashboard applies management translations when the user changes language", () => {
  assert.match(clientScript, /managementTranslations\[language\]\?\.\[key\]/);
  assert.match(clientScript, /if \(key && \(translations\[language\]\?\.\[key\] \|\| managementTranslations\[language\]\?\.\[key\]\)\)/);
});

test("dashboard loads its native WebMCP adapter before the main application", () => {
  const webmcpIndex = html.indexOf('<script src="./webmcp.js" defer></script>');
  const appIndex = html.indexOf('<script src="./app.js" defer></script>');
  assert.ok(webmcpIndex >= 0 && appIndex > webmcpIndex);
  assert.doesNotThrow(() => new Script(webmcpScript, { filename: "dashboard/webmcp.js" }));
  assert.match(clientScript, /syncDashboardWebMcp/);
});

test("dashboard WebMCP exposes only read-only data and never exposes demo mode", () => {
  for (const toolName of [
    "mouseclick_get_overview",
    "mouseclick_list_github_accounts",
    "mouseclick_list_workspaces",
  ]) assert.ok(webmcpScript.includes(toolName));

  assert.match(webmcpScript, /snapshot\?\.mode !== "live"/);
  assert.match(webmcpScript, /readOnlyHint: true/);
  assert.doesNotMatch(webmcpScript, /accessToken|refreshToken|createCodespace|startCodespace|stopCodespace/);
});
