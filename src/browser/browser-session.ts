import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { OperationQueue } from "../shared/operation-queue.js";
import { validateBrowserUrl } from "../security/url-policy.js";
import { discoverWebMcpToolsFromPage } from "./webmcp.js";

export type BrowserLauncher = (display: string | undefined) => Promise<Browser>;

export interface BrowserSessionOptions {
  headless?: boolean;
  display?: string | (() => string | undefined) | undefined;
  launchBrowser?: BrowserLauncher;
}

export class BrowserSession {
  private browser: Browser | undefined;
  private context: BrowserContext | undefined;
  private page: Page | undefined;
  private readonly launchBrowser: BrowserLauncher;
  private readonly display: string | (() => string | undefined);

  constructor(
    private readonly queue: OperationQueue,
    options: BrowserSessionOptions = {},
  ) {
    this.display = options.display ?? (() => process.env.DISPLAY);
    this.launchBrowser = options.launchBrowser ?? ((display) => {
      const env = { ...process.env };
      if (display) env.DISPLAY = display;
      else delete env.DISPLAY;
      return chromium.launch({
        headless: options.headless ?? process.env.CLOUDHAND_HEADLESS !== "false",
        args: ["--no-sandbox", "--disable-dev-shm-usage"],
        env,
      });
    });
  }

  private async getPageUnlocked(): Promise<Page> {
    if (!this.browser || !this.browser.isConnected()) {
      const display = typeof this.display === "function" ? this.display() : this.display;
      this.browser = await this.launchBrowser(display);
      this.context = undefined;
      this.page = undefined;
    }

    const activeBrowser = this.browser;
    if (!activeBrowser) throw new Error("Browser failed to initialize.");

    if (!this.context) {
      const context = await activeBrowser.newContext({
        viewport: { width: 1365, height: 900 },
        acceptDownloads: false,
      });
      this.context = context;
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

    const activeContext = this.context;
    if (!activeContext) throw new Error("Browser context failed to initialize.");

    if (!this.page || this.page.isClosed()) {
      const page = await activeContext.newPage();
      this.page = page;
      page.setDefaultTimeout(10_000);
    }

    const activePage = this.page;
    if (!activePage) throw new Error("Browser page failed to initialize.");
    return activePage;
  }

  async openPage(input: string): Promise<string> {
    const url = validateBrowserUrl(input);
    return this.queue.run(async () => {
      const page = await this.getPageUnlocked();
      await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 30_000 });
      return page.url();
    });
  }

  async clickElement(selector: string): Promise<string> {
    return this.queue.run(async () => {
      const page = await this.getPageUnlocked();
      await page.locator(selector).first().click();
      return `Clicked element matching selector: ${selector}`;
    });
  }

  async typeText(selector: string, text: string): Promise<string> {
    return this.queue.run(async () => {
      const page = await this.getPageUnlocked();
      await page.locator(selector).first().fill(text);
      return `Filled element matching selector: ${selector}`;
    });
  }

  async pressKey(key: string): Promise<string> {
    return this.queue.run(async () => {
      const page = await this.getPageUnlocked();
      await page.keyboard.press(key);
      return `Pressed key: ${key}`;
    });
  }

  async readPageState(): Promise<{ url: string; title: string }> {
    return this.queue.run(async () => {
      const page = await this.getPageUnlocked();
      return { url: page.url(), title: await page.title() };
    });
  }

  async discoverWebMcpTools() {
    return this.queue.run(async () => {
      const page = await this.getPageUnlocked();
      return discoverWebMcpToolsFromPage(page);
    });
  }

  async captureScreenshot(): Promise<Buffer> {
    return this.queue.run(async () => {
      const page = await this.getPageUnlocked();
      return page.screenshot({ type: "png", fullPage: false });
    });
  }

  async closeBrowser(): Promise<void> {
    await this.queue.run(() => this.closeUnlocked());
  }

  async closeRuntime(): Promise<void> {
    await this.queue.close(() => this.closeUnlocked());
  }

  private async closeUnlocked(): Promise<void> {
    const activeBrowser = this.browser;
    this.browser = undefined;
    this.context = undefined;
    this.page = undefined;
    if (activeBrowser?.isConnected()) await activeBrowser.close();
  }
}
