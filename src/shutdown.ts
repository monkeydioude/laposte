export interface PendingTasks {
  track(task: Promise<void>): void;
  drain(timeoutMs: number): Promise<void>;
}

export function makePendingTasks(): PendingTasks {
  const pending = new Set<Promise<void>>();

  return {
    track(task) {
      const done = () => { pending.delete(task); };
      pending.add(task);
      task.then(done, done);
    },
    async drain(timeoutMs) {
      const timeout = new Promise((resolve) => setTimeout(resolve, timeoutMs));
      await Promise.race([Promise.allSettled(pending), timeout]);
    },
  };
}

export function makeShutdown(drain: () => Promise<void>, exit: (code: number) => void): () => Promise<void> {
  let stopping = false;

  return async () => {
    if (stopping) {
      return;
    }
    stopping = true;
    await drain();
    exit(1);
  };
}
