import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withOperationLock } from "../shared/operation-lock.js";

function requireDisplay(): string {
  const display = process.env.DISPLAY;
  if (!display) {
    throw new Error("DISPLAY is not set. Start MouseClick's virtual desktop first.");
  }
  return display;
}

function run(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  const display = requireDisplay();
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

async function getScreenSize(): Promise<{ width: number; height: number }> {
  const { stdout } = await run("xdotool", ["getdisplaygeometry"]);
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

export async function moveMouse(x: number, y: number): Promise<string> {
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    throw new Error("Mouse coordinates must be integers.");
  }
  return withOperationLock(async () => {
    const size = await getScreenSize();
    if (x < 0 || y < 0 || x >= size.width || y >= size.height) {
      throw new Error(`Coordinates must be within the desktop bounds (0.. ${size.width - 1}, 0.. ${size.height - 1}).`);
    }
    await run("xdotool", ["mousemove", "--sync", String(x), String(y)]);
    return `Mouse moved to ${x},${y}.`;
  });
}

export async function clickMouse(button: number): Promise<string> {
  if (!Number.isInteger(button) || button < 1 || button > 3) {
    throw new Error("Mouse button must be 1 (left), 2 (middle), or 3 (right).");
  }
  return withOperationLock(async () => {
    await run("xdotool", ["click", String(button)]);
    return `Clicked mouse button ${button}.`;
  });
}

export async function scrollMouse(direction: "up" | "down", steps: number): Promise<string> {
  if (!Number.isInteger(steps) || steps < 1 || steps > 20) {
    throw new Error("Scroll steps must be an integer from 1 to 20.");
  }
  return withOperationLock(async () => {
    const button = direction === "up" ? "4" : "5";
    await run("xdotool", ["click", "--repeat", String(steps), "--delay", "60", button]);
    return `Scrolled ${direction} by ${steps} step(s).`;
  });
}

export async function typeDesktopText(text: string): Promise<string> {
  if (text.length > 4_000) {
    throw new Error("Desktop text is limited to 4,000 characters per action.");
  }
  return withOperationLock(async () => {
    await run("xdotool", ["type", "--clearmodifiers", "--delay", "1", "--", text]);
    return `Typed ${text.length} character(s).`;
  });
}

export async function pressDesktopKey(key: string): Promise<string> {
  if (!/^[A-Za-z0-9_+.-]{1,40}$/.test(key)) {
    throw new Error("Key must be a valid xdotool key name or shortcut such as CTRL+L or Return.");
  }
  return withOperationLock(async () => {
    await run("xdotool", ["key", "--clearmodifiers", key]);
    return `Pressed key: ${key}.`;
  });
}

export async function captureDesktopScreenshot(): Promise<Buffer> {
  return withOperationLock(async () => {
    const directory = await mkdtemp(join(tmpdir(), "mouseclick-screen-"));
    const path = join(directory, "desktop.png");
    try {
      await run("scrot", ["-o", path]);
      return await readFile(path);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
}

export async function getDesktopSize(): Promise<{ width: number; height: number }> {
  return withOperationLock(getScreenSize);
}
