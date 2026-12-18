import { createLoading, type LoadingView } from '~/utils/loading';

/**
 * The loading state of a page that waits for its data in the browser
 * (P1Loading*): `skeleton` once the wait passed 150ms, held for at least
 * 300ms, and `timedOut` after 10s, when the page shows its error screen.
 * A page the server rendered with its data never waits, so it never shows
 * a skeleton. `waiting` is true while the page has no data and a request
 * for it is in flight.
 */
export function useLoading(waiting: () => boolean) {
  const view = ref<LoadingView>({ skeleton: false, timedOut: false });
  if (import.meta.server) return { retry: (run: () => unknown) => run(), view };

  const loading = createLoading({
    clearTimeout: (handle) => clearTimeout(handle),
    now: () => performance.now(),
    onChange: (next) => {
      view.value = next;
    },
    setTimeout: (run, ms) => setTimeout(run, ms),
  });
  watch(waiting, (now) => (now ? loading.start() : loading.done()), {
    immediate: true,
  });
  onScopeDispose(() => loading.dispose());
  return {
    /** Runs a retry, waiting afresh even when a request is still open. */
    retry(run: () => unknown) {
      loading.start();
      return run();
    },
    view,
  };
}
