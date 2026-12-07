import { chromium, type Browser, type Page } from "playwright";
import { validateBrowserUrl } from "../security/url-policy.js";

let browser: Browser | undefined;
let page: Page | undefined;

async function getPage(): Promise<Page> {
  if (!browser || !browser.isConnected()) {
    browser = await chromium.launch({
      headless: process.env.CLOUDHAND_HEADLESS !== "false",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    page = undefined;
  }

  if (!page || page.isClosed()) {
    const context = await browser.newContext({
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
    page = await context.newPage();
    page.setDefaultTimeout(10_000);
  }

  return page;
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
  if (browser?.isConnected()) await browser.close();
  browser = undefined;
  page = undefined;
}
