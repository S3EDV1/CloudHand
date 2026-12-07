import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OperationQueue } from "../shared/operation-queue.js";

export type DesktopCommandRunner = (
  command: string,
  args: string[],
  display: string,
) => Promise<{ stdout: string; stderr: string }>;

export interface DesktopSessionOptions {
  display?: string | (() => string | undefined) | undefined;
  runCommand?: DesktopCommandRunner;
}

function defaultCommandRunner(
  command: string,
  args: string[],
  display: string,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        env: { ...process.env, DISPLAY: display },
        timeout: 8_000,
        maxBuffer: 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(`Desktop operation failed: ${command}`));
          return;
        }
        resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

export class DesktopSession {
  private readonly display: string | (() => string | undefined);
  private readonly runCommand: DesktopCommandRunner;

  constructor(
    private readonly queue: OperationQueue,
    options: DesktopSessionOptions = {},
  ) {
    this.display = options.display ?? (() => process.env.DISPLAY);
    this.runCommand = options.runCommand ?? defaultCommandRunner;
  }

  private requireDisplay(): string {
    const display = typeof this.display === "function" ? this.display() : this.display;
    if (!display) {
      throw new Error("DISPLAY is not set. Start MouseClick's virtual desktop first.");
    }
    return display;
  }

  private async runUnlocked(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
    return this.runCommand(command, args, this.requireDisplay());
  }

  private async getScreenSizeUnlocked(): Promise<{ width: number; height: number }> {
    const { stdout } = await this.runUnlocked("xdotool", ["getdisplaygeometry"]);
    const dimensions = stdout.trim().split(/\s+/).map(Number);
    const width = dimensions[0];
    const height = dimensions[1];
    if (
      width === undefined ||
      height === undefined ||
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width <= 0 ||
      height <= 0
    ) {
      throw new Error("Could not determine virtual desktop dimensions.");
    }
    return { width, height };
  }

  private async captureScreenshotUnlocked(): Promise<Buffer> {
    const directory = await mkdtemp(join(tmpdir(), "mouseclick-screen-"));
    const path = join(directory, "desktop.png");
    try {
      await this.runUnlocked("scrot", ["-o", path]);
      return await readFile(path);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  async moveMouse(x: number, y: number): Promise<string> {
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
      throw new Error("Mouse coordinates must be integers.");
    }
    return this.queue.run(async () => {
      const size = await this.getScreenSizeUnlocked();
      if (x < 0 || y < 0 || x >= size.width || y >= size.height) {
        throw new Error(`Coordinates must be within the desktop bounds (0.. ${size.width - 1}, 0.. ${size.height - 1}).`);
      }
      await this.runUnlocked("xdotool", ["mousemove", "--sync", String(x), String(y)]);
      return `Mouse moved to ${x},${y}.`;
    });
  }

  async clickMouse(button: number): Promise<string> {
    if (!Number.isInteger(button) || button < 1 || button > 3) {
      throw new Error("Mouse button must be 1 (left), 2 (middle), or 3 (right).");
    }
    return this.queue.run(async () => {
      await this.runUnlocked("xdotool", ["click", String(button)]);
      return `Clicked mouse button ${button}.`;
    });
  }

  async scrollMouse(direction: "up" | "down", steps: number): Promise<string> {
    if (!Number.isInteger(steps) || steps < 1 || steps > 20) {
      throw new Error("Scroll steps must be an integer from 1 to 20.");
    }
    return this.queue.run(async () => {
      const button = direction === "up" ? "4" : "5";
      await this.runUnlocked("xdotool", ["click", "--repeat", String(steps), "--delay", "60", button]);
      return `Scrolled ${direction} by ${steps} step(s).`;
    });
  }

  async typeDesktopText(text: string): Promise<string> {
    if (text.length > 4_000) {
      throw new Error("Desktop text is limited to 4,000 characters per action.");
    }
    return this.queue.run(async () => {
      await this.runUnlocked("xdotool", ["type", "--clearmodifiers", "--delay", "1", "--", text]);
      return `Typed ${text.length} character(s).`;
    });
  }

  async pressDesktopKey(key: string): Promise<string> {
    if (!/^[A-Za-z0-9_+.-]{1,40}$/.test(key)) {
      throw new Error("Key must be a valid xdotool key name or shortcut such as CTRL+L or Return.");
    }
    return this.queue.run(async () => {
      await this.runUnlocked("xdotool", ["key", "--clearmodifiers", key]);
      return `Pressed key: ${key}.`;
    });
  }

  async captureDesktopScreenshot(): Promise<Buffer> {
    return this.queue.run(() => this.captureScreenshotUnlocked());
  }

  async getDesktopSize(): Promise<{ width: number; height: number }> {
    return this.queue.run(() => this.getScreenSizeUnlocked());
  }

  async captureDesktopScreenshotAndSize(): Promise<{
    screenshot: Buffer;
    size: { width: number; height: number };
  }> {
    return this.queue.run(async () => {
      const screenshot = await this.captureScreenshotUnlocked();
      const size = await this.getScreenSizeUnlocked();
      return { screenshot, size };
    });
  }
}
