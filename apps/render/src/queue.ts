// The drawing slots: a few images at a time, a short line for the rest, and
// a clear "busy" (QueueFullError) instead of a pile of waiting requests.
// Link previews go before downloads; a request whose client is gone leaves
// the line.

export class QueueFullError extends Error {
  constructor(reason: 'full' | 'timeout') {
    super(reason === 'full' ? 'Too many images waiting' : 'Waited too long');
    this.name = 'QueueFullError';
  }
}

export type QueuePriority = 'download' | 'preview';

interface Waiter {
  priority: QueuePriority;
  start: () => void;
}

export interface Queue {
  /** Runs `job` in a slot; rejects with QueueFullError or the signal's reason. */
  run<T>(
    job: () => Promise<T>,
    options?: { priority?: QueuePriority; signal?: AbortSignal },
  ): Promise<T>;
  /** Jobs running and waiting, for logs and health checks. */
  stats(): { running: number; waiting: number };
}

export function createQueue(options: {
  concurrency: number;
  maxWaiting: number;
  maxWaitMs: number;
}): Queue {
  let running = 0;
  const waiting: Waiter[] = [];

  const next = () => {
    if (running >= options.concurrency) return;
    const index = waiting.findIndex((entry) => entry.priority === 'preview');
    const [waiter] = waiting.splice(index === -1 ? 0 : index, 1);
    waiter?.start();
  };

  return {
    run(job, { priority = 'preview', signal } = {}) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason);
        const execute = () => {
          running++;
          job()
            .then(resolve, reject)
            .finally(() => {
              running--;
              next();
            });
        };
        if (running < options.concurrency) return execute();
        if (waiting.length >= options.maxWaiting)
          return reject(new QueueFullError('full'));
        const leave = (error: unknown) => {
          const index = waiting.indexOf(waiter);
          if (index !== -1) waiting.splice(index, 1);
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          reject(error);
        };
        const onAbort = () => leave(signal?.reason);
        const timer = setTimeout(
          () => leave(new QueueFullError('timeout')),
          options.maxWaitMs,
        );
        const waiter: Waiter = {
          priority,
          start: () => {
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
            execute();
          },
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        waiting.push(waiter);
      });
    },
    stats: () => ({ running, waiting: waiting.length }),
  };
}
