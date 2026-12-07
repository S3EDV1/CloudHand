const MODEL = "gemini-3.1-flash-lite";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 30_000;

export interface VisionOptions {
  enabled?: boolean;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

export async function analyzeScreenshot(
  image: Buffer,
  question = "Describe the visible desktop. Identify the active application, visible UI elements, readable text, dialogs, and any apparent errors. State uncertainty and do not infer details that are not visible.",
  options: VisionOptions = {},
): Promise<string> {
  const enabled = options.enabled ?? process.env.MOUSECLICK_ENABLE_CLOUD_VISION === "true";
  if (!enabled) {
    throw new Error("Cloud vision is disabled. Set MOUSECLICK_ENABLE_CLOUD_VISION=true to explicitly enable screenshot upload to Google.");
  }

  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  if (!Buffer.isBuffer(image) || image.length === 0 || image.length > MAX_IMAGE_BYTES) {
    throw new Error("Screenshot must be a non-empty image no larger than 5 MiB.");
  }

  if (question.length > 2_000) {
    throw new Error("Vision question is limited to 2,000 characters.");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      contents: [{
        role: "user",
        parts: [
          { text: question },
          {
            inline_data: {
              mime_type: "image/png",
              data: image.toString("base64"),
            },
          },
        ],
      }],
      generationConfig: {
        maxOutputTokens: 512,
        temperature: 0.2,
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Gemini vision request failed with HTTP ${response.status}. Check API access and free-tier quota; no automatic paid fallback is configured.`);
  }

  const payload = await response.json() as GeminiResponse;
  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text?.trim())
    .filter((part): part is string => Boolean(part))
    .join("\n")
    .trim();

  if (!text) {
    throw new Error("Gemini returned no visual analysis text.");
  }

  return text;
}
