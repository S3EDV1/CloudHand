import { BrowserSession, type BrowserSessionOptions } from "../browser/browser-session.js";
import { DesktopSession, type DesktopSessionOptions } from "../desktop/desktop-session.js";
import { OperationQueue } from "../shared/operation-queue.js";

export interface WorkspaceRuntimeIdentity {
  workspaceId: string;
}

export interface WorkspaceRuntimeOptions extends WorkspaceRuntimeIdentity {
  display: string | (() => string | undefined);
  browser?: Omit<BrowserSessionOptions, "display">;
  desktop?: Omit<DesktopSessionOptions, "display">;
}

export class WorkspaceRuntime {
  readonly identity: Readonly<WorkspaceRuntimeIdentity>;
  readonly queue: OperationQueue;
  readonly browser: BrowserSession;
  readonly desktop: DesktopSession;
  private closePromise: Promise<void> | undefined;
  private displayResolved = false;
  private resolvedDisplay: string | undefined;
  private readonly displayProvider: () => string | undefined;
  private readonly closeDisplay: (() => Promise<void>) | undefined;

  constructor(options: WorkspaceRuntimeOptions) {
    const workspaceId = options.workspaceId.trim();
    if (!workspaceId || workspaceId.length > 256) throw new Error("Workspace runtime requires a valid workspaceId.");

    this.identity = Object.freeze({ workspaceId });
    const configuredDisplay = options.display;
    this.closeDisplay = options.closeDisplay;
    this.displayProvider = () => {
      if (!this.displayResolved) {
        const candidate = typeof configuredDisplay === "function"
          ? configuredDisplay()
          : configuredDisplay;
        if (typeof candidate === "string" && candidate.trim()) {
          this.resolvedDisplay = candidate.trim();
          this.displayResolved = true;
        }
      }
      return this.resolvedDisplay;
    };
    this.queue = new OperationQueue();
    this.browser = new BrowserSession(this.queue, {
      ...options.browser,
      display: this.displayProvider,
    });
    this.desktop = new DesktopSession(this.queue, {
      ...options.desktop,
      display: this.displayProvider,
    });
  }

  get isClosed(): boolean {
    return this.queue.isClosed;
  }

  close(): Promise<void> {
    if (!this.closePromise) {
      this.closePromise = this.browser.closeRuntime().finally(async () => {
        await this.closeDisplay?.();
      });
    }
    return this.closePromise;
  }
}

export type WorkspaceRuntimeFactory = (identity: WorkspaceRuntimeIdentity) => WorkspaceRuntime;

export interface WorkspaceRuntimeRegistryOptions {
  maxActiveRuntimes?: number;
  createRuntime: WorkspaceRuntimeFactory;
}

export class WorkspaceRuntimeRegistry {
  private readonly runtimes = new Map<string, WorkspaceRuntime>();
  private readonly maxActiveRuntimes: number;
  private readonly createRuntime: WorkspaceRuntimeFactory;

  constructor(options: WorkspaceRuntimeRegistryOptions) {
    this.maxActiveRuntimes = options.maxActiveRuntimes ?? 2;
    if (!Number.isSafeInteger(this.maxActiveRuntimes) || this.maxActiveRuntimes < 1) {
      throw new Error("maxActiveRuntimes must be a positive integer.");
    }
    this.createRuntime = options.createRuntime;
  }

  private normalizeIdentity(identity: WorkspaceRuntimeIdentity): WorkspaceRuntimeIdentity {
    const workspaceId = identity.workspaceId.trim();
    if (!workspaceId || workspaceId.length > 256) throw new Error("Workspace runtime requires a valid workspaceId.");
    return { workspaceId };
  }

  private key(identity: WorkspaceRuntimeIdentity): string {
    return this.normalizeIdentity(identity).workspaceId;
  }

  get activeCount(): number {
    for (const [key, runtime] of this.runtimes) {
      if (runtime.isClosed) this.runtimes.delete(key);
    }
    return this.runtimes.size;
  }

  getOrCreate(identity: WorkspaceRuntimeIdentity): WorkspaceRuntime {
    const runtimeIdentity = this.normalizeIdentity(identity);
    const key = this.key(runtimeIdentity);
    const existing = this.runtimes.get(key);
    if (existing && !existing.isClosed) return existing;
    if (existing) this.runtimes.delete(key);
    if (this.activeCount >= this.maxActiveRuntimes) {
      throw new Error("Maximum active workspace runtimes reached.");
    }

    const runtime = this.createRuntime(runtimeIdentity);
    if (runtime.identity.workspaceId !== runtimeIdentity.workspaceId) {
      void runtime.close().catch(() => undefined);
      throw new Error("Workspace runtime factory returned a mismatched identity.");
    }
    this.runtimes.set(key, runtime);
    return runtime;
  }

  get(identity: WorkspaceRuntimeIdentity): WorkspaceRuntime | undefined {
    const key = this.key(identity);
    const runtime = this.runtimes.get(key);
    if (runtime?.isClosed) {
      this.runtimes.delete(key);
      return undefined;
    }
    return runtime;
  }

  async close(identity: WorkspaceRuntimeIdentity): Promise<boolean> {
    const key = this.key(identity);
    const runtime = this.runtimes.get(key);
    if (!runtime) return false;
    this.runtimes.delete(key);
    await runtime.close();
    return true;
  }


  async closeAll(): Promise<void> {
    const runtimes = [...this.runtimes.values()];
    this.runtimes.clear();
    await Promise.all(runtimes.map((runtime) => runtime.close()));
  }
}
