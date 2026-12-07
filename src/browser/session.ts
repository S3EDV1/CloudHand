import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { validateBrowserUrl } from "../security/url-policy.js";

let browser: Browser | undefined;
let context: BrowserContext | undefined;
let page: Page | undefined;
let pageInitialization: Promise<Page> | undefined;

async function createPage(): Promise<Page> {
  if (!browser || !browser.isConnected()) {
    browser = await chromium.launch({
      headless: process.env.CLOUDHAND_HEADLESS !== "false",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    context = undefined;
    page = undefined;
  }

  if (!context) {
    const activeBrowser = browser;
    context = await activeBrowser.newContext({
      viewport: { width: 1365, height: 900 },
      acceptDownloads: false,
    });
    await context.route("**/*", async (route) => {
      try {
        validateBrowserUrl(route.request().url());
      } catch {
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });
  }

  if (!page || page.isClosed()) {
    page = await context.newPage();
    page.setDefaultTimeout(10_000);
  }

  return page;
}

async function getPage(): Promise<Page> {
  const pending = pageInitialization ?? (pageInitialization = createPage());
  try {
    return await pending;
  } finally {
    if (pageInitialization === pending) pageInitialization = undefined;
  }
}

export async function openPage(input: string): Promise<string> {
  const url = validateBrowserUrl(input);
  const currentPage = await getPage();
  await currentPage.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 30_000 });
  return currentPage.url();
}

export async function clickElement(selector: string): Promise<string> {
  const currentPage = await getPage();
  await currentPage.locator(selector).first().click();
  return `Clicked element matching selector: ${selector}`;
}

export async function typeText(selector: string, text: string): Promise<string> {
  const currentPage = await getPage();
  await currentPage.locator(selector).first().fill(text);
  return `Filled element matching selector: ${selector}`;
}

export async function pressKey(key: string): Promise<string> {
  const currentPage = await getPage();
  await currentPage.keyboard.press(key);
  return `Pressed key: ${key}`;
}

export async function readPageState(): Promise<{ url: string; title: string }> {
  const currentPage = await getPage();
  return { url: currentPage.url(), title: await currentPage.title() };
}

export async function captureScreenshot(): Promise<Buffer> {
  const currentPage = await getPage();
  return currentPage.screenshot({ type: "png", fullPage: false });
}

export async function closeBrowser(): Promise<void> {
  const pending = pageInitialization;
  if (pending) await pending.catch(() => undefined);

  const activeBrowser = browser;
  browser = undefined;
  context = undefined;
  page = undefined;

  if (activeBrowser?.isConnected()) await activeBrowser.close();
}
