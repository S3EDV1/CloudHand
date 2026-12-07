import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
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

const server = new McpServer({
  name: "cloudhand",
  version: "0.1.0",
});

server.registerTool(
  "browser_open",
  {
    description: "Open an HTTP or HTTPS website in CloudHand's isolated cloud browser.",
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

const transport = new StdioServerTransport();
await server.connect(transport);
