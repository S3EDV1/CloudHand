let operationQueue = Promise.resolve();

export async function withOperationLock<T>(
  operation: () => Promise<T>,
): Promise<T> {
  const previousOperation = operationQueue;
  let releaseOperation!: () => void;

  operationQueue = new Promise<void>((resolve) => {
    releaseOperation = resolve;
  });

  await previousOperation;

  try {
    return await operation();
  } finally {
    releaseOperation();
  }
}
