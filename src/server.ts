import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import {
  captureScreenshot,
  clickElement,
  closeBrowser,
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

export function createMouseClickServer(): McpServer {
  const server = new McpServer({
    name: "mouseclick",
    version: "0.1.0",
  });

  server.registerTool(
    "browser_open",
    {
      description: "Open an HTTP or HTTPS website in MouseClick's isolated cloud browser.",
      inputSchema: z.object({ url: z.string().url() }),
    },
    async ({ url }) => ({
      content: [{ type: "text", text: `Opened: ${await openPage(url)}` }],
    }),
  );

  server.registerTool(
    "browser_click",
    {
      description: "Click the first browser element matching a Playwright CSS or text selector.",
      inputSchema: z.object({ selector: z.string().min(1).max(500) }),
    },
    async ({ selector }) => ({
      content: [{ type: "text", text: await clickElement(selector) }],
    }),
  );

  server.registerTool(
    "browser_type",
    {
      description: "Fill the first browser input matching a Playwright selector.",
      inputSchema: z.object({
        selector: z.string().min(1).max(500),
        text: z.string().max(20_000),
      }),
    },
    async ({ selector, text }) => ({
      content: [{ type: "text", text: await typeText(selector, text) }],
    }),
  );

  server.registerTool(
    "browser_press_key",
    {
      description: "Press a keyboard key in the active cloud browser page.",
      inputSchema: z.object({ key: z.string().min(1).max(50) }),
    },
    async ({ key }) => ({
      content: [{ type: "text", text: await pressKey(key) }],
    }),
  );

  server.registerTool(
    "browser_get_state",
    {
      description: "Return the active browser page URL and document title.",
      inputSchema: z.object({}),
    },
    async () => {
      const state = await readPageState();
      return {
        content: [{ type: "text", text: JSON.stringify(state) }],
      };
    },
  );

  server.registerTool(
    "browser_screenshot",
    {
      description: "Capture the visible browser viewport as a PNG image.",
      inputSchema: z.object({}),
    },
    async () => {
      const screenshot = await captureScreenshot();
      return {
        content: [{
          type: "image",
          data: screenshot.toString("base64"),
          mimeType: "image/png",
        }],
      };
    },
  );

  server.registerTool(
    "browser_close",
    {
      description: "Close the isolated browser and release its resources.",
      inputSchema: z.object({}),
    },
    async () => {
      await closeBrowser();
      return { content: [{ type: "text", text: "Browser closed." }] };
    },
  );

  server.registerTool(
    "desktop_get_size",
    {
      description: "Get the width and height of MouseClick's virtual Linux desktop.",
      inputSchema: z.object({}),
    },
    async () => {
      const size = await getDesktopSize();
      return { content: [{ type: "text", text: JSON.stringify(size) }] };
    },
  );

  server.registerTool(
    "desktop_move_mouse",
    {
      description: "Move the pointer to integer coordinates on the virtual desktop.",
      inputSchema: z.object({
        x: z.number().int().min(0).max(16_384),
        y: z.number().int().min(0).max(16_384),
      }),
    },
    async ({ x, y }) => ({
      content: [{ type: "text", text: await moveMouse(x, y) }],
    }),
  );

  server.registerTool(
    "desktop_click",
    {
      description: "Click the left, middle, or right mouse button on the virtual desktop.",
      inputSchema: z.object({ button: z.number().int().min(1).max(3) }),
    },
    async ({ button }) => ({
      content: [{ type: "text", text: await clickMouse(button) }],
    }),
  );

  server.registerTool(
    "desktop_scroll",
    {
      description: "Scroll the virtual desktop up or down by a bounded number of steps.",
      inputSchema: z.object({
        direction: z.enum(["up", "down"]),
        steps: z.number().int().min(1).max(20),
      }),
    },
    async ({ direction, steps }) => ({
      content: [{ type: "text", text: await scrollMouse(direction, steps) }],
    }),
  );

  server.registerTool(
    "desktop_type_text",
    {
      description: "Type up to 4,000 characters into the currently focused desktop application.",
      inputSchema: z.object({ text: z.string().max(4_000) }),
    },
    async ({ text }) => ({
      content: [{ type: "text", text: await typeDesktopText(text) }],
    }),
  );

  server.registerTool(
    "desktop_press_key",
    {
      description: "Press a desktop key or shortcut such as CTRL+L, ALT+TAB, or Return.",
      inputSchema: z.object({ key: z.string().min(1).max(40) }),
    },
    async ({ key }) => ({
      content: [{ type: "text", text: await pressDesktopKey(key) }],
    }),
  );

  server.registerTool(
    "desktop_screenshot",
    {
      description: "Capture the entire virtual Linux desktop as a PNG image.",
      inputSchema: z.object({}),
    },
    async () => {
      const screenshot = await captureDesktopScreenshot();
      return {
        content: [{
          type: "image",
          data: screenshot.toString("base64"),
          mimeType: "image/png",
        }],
      };
    },
  );

  server.registerTool(
    "desktop_observe",
    {
      description: "Capture the full virtual desktop and optionally analyze the screenshot with Google Gemini. Cloud upload is disabled unless MOUSECLICK_ENABLE_CLOUD_VISION=true is explicitly set.",
      inputSchema: z.object({
        question: z.string().max(2_000).optional(),
      }),
    },
    async ({ question }) => {
      const result = await observeDesktop(question);
      const status = [
        `Captured at: ${result.capturedAt}`,
        `Desktop size: ${result.size.width}x${result.size.height}`,
        result.analysis ? `AI visual analysis:\n${result.analysis}` : result.notice ?? "Screenshot captured; no analysis was returned.",
      ].join("\n");
      return {
        content: [
          { type: "text", text: status },
          {
            type: "image",
            data: result.screenshot.toString("base64"),
            mimeType: "image/png",
          },
        ],
      };
    },
  );

  return server;
}
