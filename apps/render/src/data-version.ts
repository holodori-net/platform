/**
 * The masterVersion the images are drawn from; undefined when it is not known
 * for sure. The API's answers are kept for `ttlMs`, so for that long after a
 * new version shows, an image can still be drawn from the one before.
 */
export function createDataVersion(
  deps: {
    /** The version the API serves now. */
    current: () => Promise<string>;
    now: () => number;
  },
  options: { ttlMs: number },
): () => Promise<string | undefined> {
  let seen: undefined | { settled: number; version: string };
  return async () => {
    const version = await deps.current().catch(() => undefined);
    if (version === undefined) return undefined;
    if (seen?.version !== version)
      // Nothing is kept yet when the service starts.
      seen = { settled: seen ? deps.now() + options.ttlMs : 0, version };
    return deps.now() >= seen.settled ? version : undefined;
  };
}
