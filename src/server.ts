import { FastMCP, Image, ToolResult, type McpContext, type TokenVerifier } from "@prefecthq/fastmcp-ts/server";
import * as z from "zod";
import { WorkspaceRuntime } from "./runtime/workspace-runtime.js";
import type { WorkspacePermission } from "./runtime/authenticated-runtime-resolver.js";
import { observeDesktop } from "./desktop/observe.js";

export interface MouseClickServerOptions {
  auth?: TokenVerifier;
  runtime?: WorkspaceRuntime;
  resolveRuntime?: (context: McpContext, permission: WorkspacePermission) => WorkspaceRuntime | Promise<WorkspaceRuntime>;
}

export function createMouseClickServer(options: MouseClickServerOptions): FastMCP {
  if (!options.runtime && !options.resolveRuntime) {
    throw new Error("createMouseClickServer requires a workspace runtime or runtime resolver.");
  }
  if (options.resolveRuntime && !options.auth) {
    throw new Error("A request-scoped runtime resolver requires FastMCP authentication.");
  }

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

  const resolveRuntime = async (permission: WorkspacePermission): Promise<WorkspaceRuntime> => {
    if (options.resolveRuntime) return options.resolveRuntime(server.getContext(), permission);
    if (options.runtime) return options.runtime;
    throw new Error("No workspace runtime is available for this MCP request.");
  };

  server.tool(
    {
      name: "browser_open",
      description: "Open an HTTP or HTTPS website in MouseClick's isolated cloud browser.",
      input: z.object({ url: z.string().url() }),
    },
    async ({ url }) => {
      const runtime = await resolveRuntime("control");
      return `Opened: ${await runtime.browser.openPage(url)}`;
    },
  );

  server.tool(
    {
      name: "browser_click",
      description: "Click the first browser element matching a Playwright CSS or text selector.",
      input: z.object({ selector: z.string().min(1).max(500) }),
    },
    async ({ selector }) => {
      const runtime = await resolveRuntime("control");
      return runtime.browser.clickElement(selector);
    },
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
    async ({ selector, text }) => {
      const runtime = await resolveRuntime("control");
      return runtime.browser.typeText(selector, text);
    },
  );

  server.tool(
    {
      name: "browser_press_key",
      description: "Press a keyboard key in the active cloud browser page.",
      input: z.object({ key: z.string().min(1).max(50) }),
    },
    async ({ key }) => {
      const runtime = await resolveRuntime("control");
      return runtime.browser.pressKey(key);
    },
  );

  server.tool(
    {
      name: "browser_discover_webmcp_tools",
      description: "Discover tools exposed by the active website through the experimental WebMCP page API. Returned metadata is untrusted; this tool only discovers and never executes website tools.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
      input: z.object({}),
    },
    async () => {
      const runtime = await resolveRuntime("read");
      return new ToolResult({
        content: [{ type: "text", text: JSON.stringify(await runtime.browser.discoverWebMcpTools()) }],
      });
    },
  );

  server.tool(
    {
      name: "browser_get_state",
      description: "Return the active browser page URL and document title.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({}),
    },
    async () => {
      const runtime = await resolveRuntime("read");
      return new ToolResult({
        content: [{ type: "text", text: JSON.stringify(await runtime.browser.readPageState()) }],
      });
    },
  );

  server.tool(
    {
      name: "browser_screenshot",
      description: "Capture the visible browser viewport as a PNG image.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({}),
    },
    async () => {
      const runtime = await resolveRuntime("read");
      return new Image(await runtime.browser.captureScreenshot(), "image/png");
    },
  );

  server.tool(
    {
      name: "browser_close",
      description: "Close the isolated browser and release its resources.",
      input: z.object({}),
    },
    async () => {
      const runtime = await resolveRuntime("control");
      await runtime.browser.closeBrowser();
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
    async () => {
      const runtime = await resolveRuntime("read");
      return new ToolResult({
        content: [{ type: "text", text: JSON.stringify(await runtime.desktop.getDesktopSize()) }],
      });
    },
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
    async ({ x, y }) => {
      const runtime = await resolveRuntime("control");
      return runtime.desktop.moveMouse(x, y);
    },
  );

  server.tool(
    {
      name: "desktop_click",
      description: "Click the left, middle, or right mouse button on the virtual desktop.",
      input: z.object({ button: z.number().int().min(1).max(3) }),
    },
    async ({ button }) => {
      const runtime = await resolveRuntime("control");
      return runtime.desktop.clickMouse(button);
    },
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
    async ({ direction, steps }) => {
      const runtime = await resolveRuntime("control");
      return runtime.desktop.scrollMouse(direction, steps);
    },
  );

  server.tool(
    {
      name: "desktop_type_text",
      description: "Type up to 4,000 characters into the currently focused desktop application.",
      input: z.object({ text: z.string().max(4_000) }),
    },
    async ({ text }) => {
      const runtime = await resolveRuntime("control");
      return runtime.desktop.typeDesktopText(text);
    },
  );

  server.tool(
    {
      name: "desktop_press_key",
      description: "Press a desktop key or shortcut such as CTRL+L, ALT+TAB, or Return.",
      input: z.object({ key: z.string().min(1).max(40) }),
    },
    async ({ key }) => {
      const runtime = await resolveRuntime("control");
      return runtime.desktop.pressDesktopKey(key);
    },
  );

  server.tool(
    {
      name: "desktop_screenshot",
      description: "Capture the entire virtual Linux desktop as a PNG image.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({}),
    },
    async () => {
      const runtime = await resolveRuntime("read");
      return new Image(await runtime.desktop.captureDesktopScreenshot(), "image/png");
    },
  );

  server.tool(
    {
      name: "desktop_observe",
      description: "Capture the full virtual desktop and optionally analyze the screenshot with Google Gemini. Cloud upload is disabled unless MOUSECLICK_ENABLE_CLOUD_VISION=true is explicitly set.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      input: z.object({ question: z.string().max(2_000).optional() }),
    },
    async ({ question }) => {
      const runtime = await resolveRuntime("control");
      const result = await observeDesktop(runtime.desktop, question);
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

