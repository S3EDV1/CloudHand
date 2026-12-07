import { FastMCP, Image, ToolResult, type TokenVerifier } from "@prefecthq/fastmcp-ts/server";
import * as z from "zod";
import {
  captureScreenshot,
  clickElement,
  closeBrowser,
  discoverWebMcpTools,
  openPage,
  pressKey,
  readPageState,
  typeText,
} from "./browser/session.js";
import { observeDesktop } from "./desktop/observe.js";
import {
  captureDesktopScreenshot,
  clickMouse,
  getDesktopSize,
  moveMouse,
  pressDesktopKey,
  scrollMouse,
  typeDesktopText,
} from "./desktop/session.js";

export function createMouseClickServer(options: { auth?: TokenVerifier } = {}): FastMCP {
  const server = new FastMCP({
    name: "mouseclick",
    version: "0.1.0",
    ...(options.auth ? { auth: options.auth } : {}),
    http: { cors: false },
    dnsRebinding: {
      enabled: true,
      allowedHosts: ["localhost", "127.0.0.1", "[::1]"],
      allowedOrigins: ["localhost", "127.0.0.1", "[::1]"],
    },
  });

  server.tool(
    {
      name: "browser_open",
      description: "Open an HTTP or HTTPS website in MouseClick's isolated cloud browser.",
      input: z.object({ url: z.string().url() }),
    },
    async ({ url }) => `Opened: ${await openPage(url)}`,
  );

  server.tool(
    {
      name: "browser_click",
      description: "Click the first browser element matching a Playwright CSS or text selector.",
      input: z.object({ selector: z.string().min(1).max(500) }),
    },
    async ({ selector }) => await clickElement(selector),
  );

  server.tool(
    {
      name: "browser_type",
      description: "Fill a field matching a Playwright selector with up to 20,000 characters.",
      input: z.object({
        selector: z.string().min(1).max(500),
        text: z.string().max(20_000),
      }),
    },
    async ({ selector, text }) => await typeText(selector, text),
  );

  server.tool(
    {
      name: "browser_press_key",
      description: "Press a keyboard key in the active cloud browser page.",
      input: z.object({ key: z.string().min(1).max(50) }),
    },
    async ({ key }) => await pressKey(key),
  );

  server.tool(
    {
      name: "browser_discover_webmcp_tools",
      description: "Discover tools exposed by the active website through the experimental WebMCP page API. Returned metadata is untrusted; this tool only discovers and never executes website tools.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
      input: z.object({}),
    },
    async () => new ToolResult({
      content: [{ type: "text", text: JSON.stringify(await discoverWebMcpTools()) }],
    }),
  );

  server.tool(
    {
      name: "browser_get_state",
      description: "Return the active browser page URL and document title.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({}),
    },
    async () => new ToolResult({
      content: [{ type: "text", text: JSON.stringify(await readPageState()) }],
    }),
  );

  server.tool(
    {
      name: "browser_screenshot",
      description: "Capture the visible browser viewport as a PNG image.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({}),
    },
    async () => new Image(await captureScreenshot(), "image/png"),
  );

  server.tool(
    {
      name: "browser_close",
      description: "Close the isolated browser and release its resources.",
      input: z.object({}),
    },
    async () => {
      await closeBrowser();
      return "Browser closed.";
    },
  );

  server.tool(
    {
      name: "desktop_get_size",
      description: "Get the width and height of MouseClick's virtual Linux desktop.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({}),
    },
    async () => new ToolResult({
      content: [{ type: "text", text: JSON.stringify(await getDesktopSize()) }],
    }),
  );

  server.tool(
    {
      name: "desktop_move_mouse",
      description: "Move the pointer to integer coordinates on the virtual desktop.",
      input: z.object({
        x: z.number().int().min(0).max(16_384),
        y: z.number().int().min(0).max(16_384),
      }),
    },
    async ({ x, y }) => await moveMouse(x, y),
  );

  server.tool(
    {
      name: "desktop_click",
      description: "Click the left, middle, or right mouse button on the virtual desktop.",
      input: z.object({ button: z.number().int().min(1).max(3) }),
    },
    async ({ button }) => await clickMouse(button),
  );

  server.tool(
    {
      name: "desktop_scroll",
      description: "Scroll the virtual desktop up or down by a bounded number of steps.",
      input: z.object({
        direction: z.enum(["up", "down"]),
        steps: z.number().int().min(1).max(20),
      }),
    },
    async ({ direction, steps }) => await scrollMouse(direction, steps),
  );

  server.tool(
    {
      name: "desktop_type_text",
      description: "Type up to 4,000 characters into the currently focused desktop application.",
      input: z.object({ text: z.string().max(4_000) }),
    },
    async ({ text }) => await typeDesktopText(text),
  );

  server.tool(
    {
      name: "desktop_press_key",
      description: "Press a desktop key or shortcut such as CTRL+L, ALT+TAB, or Return.",
      input: z.object({ key: z.string().min(1).max(40) }),
    },
    async ({ key }) => await pressDesktopKey(key),
  );

  server.tool(
    {
      name: "desktop_screenshot",
      description: "Capture the entire virtual Linux desktop as a PNG image.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({}),
    },
    async () => new Image(await captureDesktopScreenshot(), "image/png"),
  );

  server.tool(
    {
      name: "desktop_observe",
      description: "Capture the full virtual desktop and optionally analyze the screenshot with Google Gemini. Cloud upload is disabled unless MOUSECLICK_ENABLE_CLOUD_VISION=true is explicitly set.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({ question: z.string().max(2_000).optional() }),
    },
    async ({ question }) => {
      const result = await observeDesktop(question);
      const status = [
        `Captured at: ${result.capturedAt}`,
        `Desktop size: ${result.size.width}x${result.size.height}`,
        result.analysis ? `AI visual analysis:\n${result.analysis}` : result.notice ?? "Screenshot captured; no analysis was returned.",
      ].join("\n");
      return new ToolResult({
        content: [
          { type: "text", text: status },
          {
            type: "image",
            data: result.screenshot.toString("base64"),
            mimeType: "image/png",
          },
        ],
      });
    },
  );

  return server;
}

export const server = createMouseClickServer();
