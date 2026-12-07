import { captureDesktopScreenshot } from "./session.js";
import { analyzeScreenshot } from "../vision/gemini.js";

type ScreenshotCapture = () => Promise<Buffer>;

export async function observeDesktop(
  question?: string,
  capture: ScreenshotCapture = captureDesktopScreenshot,
): Promise<{
  screenshot: Buffer;
  analysis?: string;
  notice?: string;
}> {
  const screenshot = await capture();

  if (process.env.MOUSECLICK_ENABLE_CLOUD_VISION !== "true") {
    return {
      screenshot,
      notice: "Screenshot captured. AI vision analysis was not run because cloud vision is disabled.",
    };
  }

  try {
    const analysis = await analyzeScreenshot(screenshot, question);
    return { screenshot, analysis };
  } catch (error) {
    return {
      screenshot,
      notice: error instanceof Error
        ? `Screenshot captured, but AI vision analysis failed: ${error.message}`
        : "Screenshot captured, but AI vision analysis failed with an unknown error.",
    };
  }
}
