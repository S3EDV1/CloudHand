import { captureDesktopScreenshot, getDesktopSize } from "./session.js";
import { analyzeScreenshot } from "../vision/gemini.js";

type ScreenshotCapture = () => Promise<Buffer>;
type DesktopSizeReader = () => Promise<{ width: number; height: number }>;

export async function observeDesktop(
  question?: string,
  capture: ScreenshotCapture = captureDesktopScreenshot,
  readSize: DesktopSizeReader = getDesktopSize,
): Promise<{
  screenshot: Buffer;
  capturedAt: string;
  size: { width: number; height: number };
  analysis?: string;
  notice?: string;
}> {
  const screenshot = await capture();
  const capturedAt = new Date().toISOString();
  const size = await readSize();

  if (process.env.MOUSECLICK_ENABLE_CLOUD_VISION !== "true") {
    return {
      screenshot,
      capturedAt,
      size,
      notice: "Screenshot captured. AI vision analysis was not run because cloud vision is disabled.",
    };
  }

  try {
    const analysis = await analyzeScreenshot(screenshot, question);
    return { screenshot, capturedAt, size, analysis };
  } catch (error) {
    return {
      screenshot,
      capturedAt,
      size,
      notice: error instanceof Error
        ? `Screenshot captured, but AI vision analysis failed: ${error.message}`
        : "Screenshot captured, but AI vision analysis failed with an unknown error.",
    };
  }
}
