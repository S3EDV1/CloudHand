import assert from "node:assert/strict";
import test from "node:test";
import type { Browser } from "playwright";
import { OperationQueue } from "../shared/operation-queue.js";
import { BrowserSession } from "./browser-session.js";

function fakeBrowser(initialUrl: string) {
  let currentUrl = "about:blank";
  let closed = false;
  const events: string[] = [];
  const page = {
    isClosed: () => false,
    setDefaultTimeout: () => undefined,
    goto: async (url: string) => {
      currentUrl = url;
      events.push(`goto:${url}`);
    },
    url: () => currentUrl,
    title: async () => initialUrl,
    locator: (selector: string) => ({
      first: () => ({
        click: async () => events.push(`click:${selector}`),
        fill: async (value: string) => events.push(`fill:${selector}:${value}`),
      }),
    }),
    keyboard: { press: async (key: string) => events.push(`key:${key}`) },
    screenshot: async () => Buffer.from(initialUrl),
  };
  const context = {
    route: async () => undefined,
    newPage: async () => page,
  };
  const browser = {
    isConnected: () => !closed,
    newContext: async () => context,
    close: async () => {
      closed = true;
      events.push("close");
    },
  };
  return { browser: browser as unknown as Browser, events, isClosed: () => closed };
}

test("browser sessions own independent browsers and pages", async () => {
  const firstQueue = new OperationQueue();
  const secondQueue = new OperationQueue();
  const firstFake = fakeBrowser("first");
  const secondFake = fakeBrowser("second");
  const first = new BrowserSession(firstQueue, { launchBrowser: async () => firstFake.browser });
  const second = new BrowserSession(secondQueue, { launchBrowser: async () => secondFake.browser });

  assert.equal(await first.openPage("https://example.com/first"), "https://example.com/first");
  assert.equal(await second.openPage("https://example.org/second"), "https://example.org/second");
  assert.deepEqual(await first.readPageState(), { url: "https://example.com/first", title: "first" });
  assert.deepEqual(await second.readPageState(), { url: "https://example.org/second", title: "second" });

  await first.closeBrowser();
  assert.equal(firstFake.isClosed(), true);
  assert.equal(secondFake.isClosed(), false);
  assert.equal((await second.readPageState()).url, "https://example.org/second");

  await Promise.all([firstQueue.close(), secondQueue.close()]);
});

test("closing a runtime closes its browser and rejects future browser operations", async () => {
  const queue = new OperationQueue();
  const fake = fakeBrowser("runtime");
  const browser = new BrowserSession(queue, { launchBrowser: async () => fake.browser });
  await browser.openPage("https://example.com/");
  await browser.closeRuntime();

  assert.equal(fake.isClosed(), true);
  await assert.rejects(browser.readPageState(), /queue is closed/i);
  await browser.closeRuntime();
});
