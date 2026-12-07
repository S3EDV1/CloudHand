export class OperationQueue {
  private tail: Promise<void> = Promise.resolve();
  private closed = false;
  private closePromise: Promise<void> | undefined;

  get isClosed(): boolean {
    return this.closed;
  }

  run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.closed) return Promise.reject(new Error("Workspace operation queue is closed."));

    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });

    return (async () => {
      await previous;
      if (this.closed) {
        release();
        throw new Error("Workspace operation queue is closed.");
      }

      try {
        return await operation();
      } finally {
        release();
      }
    })();
  }

  close(finalizer?: () => Promise<void>): Promise<void> {
    if (this.closePromise) return this.closePromise;

    this.closed = true;
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });

    this.closePromise = (async () => {
      await previous;
      try {
        await finalizer?.();
      } finally {
        release();
      }
    })();

    return this.closePromise;
  }
}
