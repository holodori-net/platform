export interface RetryOptions {
  /** Total tries, including the first. */
  attempts: number;
  /** Delay before the second try; doubles after each failure. */
  baseDelayMs: number;
  /** Whether a failure is worth another try; default: always. */
  retryable?: (error: unknown) => boolean;
  signal?: AbortSignal;
}

export interface RetryDeps {
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** Runs `fn` until it succeeds or the tries run out; rethrows the last error. */
export async function retry<T>(
  deps: RetryDeps,
  options: RetryOptions,
  fn: (attempt: number) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      const last = attempt >= options.attempts;
      if (
        last ||
        options.signal?.aborted ||
        !(options.retryable?.(error) ?? true)
      )
        throw error;
      await deps.sleep(
        options.baseDelayMs * 2 ** (attempt - 1),
        options.signal,
      );
    }
  }
}
