import assert from "node:assert/strict";
import test from "node:test";
import { analyzeScreenshot } from "./gemini.js";

const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

test("cloud vision requires explicit opt-in before sending an image", async () => {
  let called = false;
  const fetchImpl: typeof fetch = async () => {
    called = true;
    return new Response("{}");
  };

  await assert.rejects(
    analyzeScreenshot(image, "Describe this screen", {
      enabled: false,
      apiKey: "test-key",
      fetchImpl,
    }),
    /Cloud vision is disabled/,
  );
  assert.equal(called, false);
});

test("Gemini vision sends inline PNG bytes and returns model text", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const fetchImpl: typeof fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "A desktop with a terminal window." }] } }],
    }), { status: 200 });
  };

  const result = await analyzeScreenshot(image, "Describe this screen", {
    enabled: true,
    apiKey: "test-key",
    fetchImpl,
  });

  assert.equal(result, "A desktop with a terminal window.");
  assert.match(requestUrl, /gemini-3\.1-flash-lite:generateContent$/);
  assert.equal((requestInit?.headers as Record<string, string>)["x-goog-api-key"], "test-key");
  const body = JSON.parse(String(requestInit?.body));
  assert.equal(body.contents[0].parts[1].inline_data.mime_type, "image/png");
  assert.equal(body.contents[0].parts[1].inline_data.data, image.toString("base64"));
  assert.equal(body.generationConfig.maxOutputTokens, 512);
});

test("Gemini HTTP errors are surfaced without exposing credentials", async () => {
  const fetchImpl: typeof fetch = async () => new Response("private provider detail", { status: 429 });
  await assert.rejects(
    analyzeScreenshot(image, "Describe this screen", {
      enabled: true,
      apiKey: "secret-test-key",
      fetchImpl,
    }),
    (error: Error) => {
      assert.match(error.message, /HTTP 429/);
      assert.doesNotMatch(error.message, /secret-test-key|private provider detail/);
      return true;
    },
  );
});

test("oversized screenshots are rejected before a network request", async () => {
  let called = false;
  const fetchImpl: typeof fetch = async () => {
    called = true;
    return new Response("{}");
  };
  await assert.rejects(
    analyzeScreenshot(Buffer.alloc(5 * 1024 * 1024 + 1), "Describe", {
      enabled: true,
      apiKey: "test-key",
      fetchImpl,
    }),
    /no larger than 5 MiB/,
  );
  assert.equal(called, false);
});
