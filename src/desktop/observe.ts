import type { DesktopSession } from "./desktop-session.js";
import { analyzeScreenshot } from "../vision/gemini.js";

type DesktopObservationSource = Pick<DesktopSession, "captureDesktopScreenshotAndSize">;

export async function observeDesktop(
  desktop: DesktopObservationSource,
  question?: string,
): Promise<{
  screenshot: Buffer;
  capturedAt: string;
  size: { width: number; height: number };
  analysis?: string;
  notice?: string;
}> {
  const { screenshot, size } = await desktop.captureDesktopScreenshotAndSize();
  const capturedAt = new Date().toISOString();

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
