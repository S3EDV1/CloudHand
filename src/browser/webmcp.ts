import type { Page } from "playwright";

const MAX_DISCOVERED_TOOLS = 40;
const MAX_TOOL_DESCRIPTION_LENGTH = 2_048;
const MAX_TOOL_TITLE_LENGTH = 256;
const MAX_SCHEMA_BYTES = 16_384;
const MAX_TOTAL_METADATA_BYTES = 128 * 1_024;

export type WebMcpToolMetadata = {
  name: string;
  title?: string;
  description: string;
  origin: string;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    consequentialHint: boolean;
    untrustedContentHint: boolean;
    debugging: boolean;
  };
};

export type WebMcpDiscovery = {
  supported: boolean;
  origin: string | null;
  tools: WebMcpToolMetadata[];
  notice?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneSchema(value: unknown, label: string): Record<string, unknown> | undefined {
  if (value === undefined || value === null) return undefined;

  let parsed: unknown = value;
  if (typeof parsed === "string") {
    if (new TextEncoder().encode(parsed).byteLength > MAX_SCHEMA_BYTES) {
      throw new Error(`WebMCP ${label} exceeds the size limit.`);
    }
    try {
      parsed = JSON.parse(parsed) as unknown;
    } catch {
      throw new Error(`WebMCP ${label} is not valid JSON Schema JSON.`);
    }
  }
  if (!isRecord(parsed)) throw new Error(`WebMCP ${label} must be a JSON Schema object.`);

  let serialized: string;
  try {
    serialized = JSON.stringify(parsed);
  } catch {
    throw new Error(`WebMCP ${label} is not serializable.`);
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_SCHEMA_BYTES) {
    throw new Error(`WebMCP ${label} exceeds the size limit.`);
  }

  const cloned: unknown = JSON.parse(serialized);
  if (!isRecord(cloned)) throw new Error(`WebMCP ${label} must be a JSON Schema object.`);
  return cloned;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean {
  return record[key] === true;
}

export function normalizeDiscoveredTools(raw: unknown, pageUrl: string): WebMcpToolMetadata[] {
  let activeUrl: URL;
  try {
    activeUrl = new URL(pageUrl);
  } catch {
    throw new Error("WebMCP discovery requires a valid HTTP or HTTPS page URL.");
  }
  if (activeUrl.protocol !== "http:" && activeUrl.protocol !== "https:") {
    throw new Error("WebMCP discovery requires an HTTP or HTTPS page URL.");
  }

  if (!Array.isArray(raw)) throw new Error("WebMCP returned an invalid tool list.");
  if (raw.length > MAX_DISCOVERED_TOOLS) {
    throw new Error(`WebMCP returned more than the maximum of ${MAX_DISCOVERED_TOOLS} tools.`);
  }

  const seenNames = new Set<string>();
  const normalized = raw.map((candidate, index) => {
    if (!isRecord(candidate)) throw new Error(`WebMCP tool ${index} has invalid metadata.`);

    const name = candidate.name;
    if (typeof name !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(name)) {
      throw new Error(`WebMCP tool ${index} has an invalid name.`);
    }
    if (seenNames.has(name)) throw new Error(`WebMCP returned a duplicate tool name: ${name}.`);
    seenNames.add(name);

    const description = candidate.description;
    if (typeof description !== "string" || description.trim().length === 0 || description.length > MAX_TOOL_DESCRIPTION_LENGTH) {
      throw new Error(`WebMCP tool ${name} has an invalid description.`);
    }

    const originValue = candidate.origin;
    if (typeof originValue !== "string") throw new Error(`WebMCP tool ${name} has no valid origin.`);
    let toolOrigin: string;
    try {
      toolOrigin = new URL(originValue).origin;
    } catch {
      throw new Error(`WebMCP tool ${name} has an invalid origin.`);
    }
    if (originValue !== toolOrigin) throw new Error(`WebMCP tool ${name} origin is not canonical.`);
    if (toolOrigin !== activeUrl.origin) {
      throw new Error(`WebMCP tool ${name} origin does not match the active page origin.`);
    }

    const title = candidate.title;
    if (title !== undefined && title !== null && (typeof title !== "string" || title.length > MAX_TOOL_TITLE_LENGTH)) {
      throw new Error(`WebMCP tool ${name} has an invalid title.`);
    }

    const rawAnnotations = isRecord(candidate.annotations) ? candidate.annotations : {};
    const inputSchema = cloneSchema(candidate.inputSchema, `${name} input schema`);
    const outputSchema = cloneSchema(candidate.outputSchema, `${name} output schema`);
    return {
      name,
      ...(typeof title === "string" ? { title } : {}),
      description,
      origin: toolOrigin,
      ...(inputSchema ? { inputSchema } : {}),
      ...(outputSchema ? { outputSchema } : {}),
      annotations: {
        readOnlyHint: readBoolean(rawAnnotations, "readOnlyHint"),
        consequentialHint: readBoolean(rawAnnotations, "consequentialHint"),
        untrustedContentHint: readBoolean(rawAnnotations, "untrustedContentHint"),
        debugging: readBoolean(rawAnnotations, "debugging"),
      },
    };
  });

  const totalBytes = new TextEncoder().encode(JSON.stringify(normalized)).byteLength;
  if (totalBytes > MAX_TOTAL_METADATA_BYTES) {
    throw new Error("WebMCP total metadata exceeds the size limit.");
  }
  return normalized;
}

export async function discoverWebMcpToolsFromPage(page: Page): Promise<WebMcpDiscovery> {
  const pageUrl = page.url();
  let activeUrl: URL;
  try {
    activeUrl = new URL(pageUrl);
  } catch {
    return {
      supported: false,
      origin: null,
      tools: [],
      notice: "Open an HTTP or HTTPS page before checking for WebMCP support.",
    };
  }
  if (activeUrl.protocol !== "http:" && activeUrl.protocol !== "https:") {
    return {
      supported: false,
      origin: null,
      tools: [],
      notice: "Open an HTTP or HTTPS page before checking for WebMCP support.",
    };
  }

  const raw = await page.evaluate(async (limits) => {
    type PageTool = {
      name: string;
      title?: string | null;
      description: string;
      origin: string;
      inputSchema?: unknown;
      outputSchema?: unknown;
      annotations?: unknown;
    };
    type ModelContextLike = { getTools?: () => Promise<PageTool[]> };
    const modelContext = (document as Document & { modelContext?: ModelContextLike }).modelContext;
    if (!modelContext || typeof modelContext.getTools !== "function") return null;

    let tools: PageTool[];
    try {
      tools = await modelContext.getTools();
    } catch {
      return { discoveryBlocked: true };
    }
    if (tools.length > limits.maxTools) return { tooManyTools: true };

    const result = tools.map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      origin: tool.origin,
      inputSchema: tool.inputSchema,
      outputSchema: tool.outputSchema,
      annotations: tool.annotations,
    }));
    const metadataBytes = new TextEncoder().encode(JSON.stringify(result)).byteLength;
    if (metadataBytes > limits.maxTotalBytes) throw new Error("WebMCP total metadata exceeds the size limit.");
    return result;
  }, { maxTools: MAX_DISCOVERED_TOOLS, maxTotalBytes: MAX_TOTAL_METADATA_BYTES });

  if (raw === null) {
    return {
      supported: false,
      origin: activeUrl.origin,
      tools: [],
      notice: "This browser or page does not expose the WebMCP API. Existing Playwright controls remain available.",
    };
  }

  if (isRecord(raw) && raw.discoveryBlocked === true) {
    return {
      supported: true,
      origin: activeUrl.origin,
      tools: [],
      notice: "The page or browser policy blocked WebMCP discovery. Existing Playwright controls remain available.",
    };
  }

  if (isRecord(raw) && raw.tooManyTools === true) {
    throw new Error(`WebMCP returned more than the maximum of ${MAX_DISCOVERED_TOOLS} tools.`);
  }

  return {
    supported: true,
    origin: activeUrl.origin,
    tools: normalizeDiscoveredTools(raw, pageUrl),
  };
}
