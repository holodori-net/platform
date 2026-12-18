/**
 * When a page that waits for its data shows its skeleton (P1Loading*):
 * not before `delay` (data that arrives sooner never flashes one), then for
 * at least `minShown` once it is up, and after `timeout` the wait counts as
 * failed so the page can show its error screen instead.
 */
export interface LoadingTiming {
  delay: number;
  minShown: number;
  timeout: number;
}

export const loadingTiming: LoadingTiming = {
  delay: 150,
  minShown: 300,
  timeout: 10_000,
};

export interface LoadingView {
  /** The skeleton is drawn. */
  skeleton: boolean;
  /** The wait took longer than `timeout`. */
  timedOut: boolean;
}

export interface LoadingDeps {
  clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
  now: () => number;
  /** Called with the new view whenever it changes. */
  onChange: (view: LoadingView) => void;
  setTimeout: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
}

export interface LoadingController {
  /** Stops every timer. */
  dispose(): void;
  /** The data is no longer awaited (it arrived, or the request failed). */
  done(): void;
  /**
   * The page starts, or starts again, to wait for its data. `atOnce` draws
   * the skeleton now, with no minimum time on screen: for a page that opens
   * without its data, whose first frame would otherwise be empty.
   */
  start(options?: { atOnce?: boolean }): void;
}

export function createLoading(
  deps: LoadingDeps,
  timing: LoadingTiming = loadingTiming,
): LoadingController {
  const view: LoadingView = { skeleton: false, timedOut: false };
  let shownAt = 0;
  let show: ReturnType<typeof setTimeout> | undefined;
  let hide: ReturnType<typeof setTimeout> | undefined;
  let fail: ReturnType<typeof setTimeout> | undefined;

  const set = (next: Partial<LoadingView>) => {
    const changed = (Object.keys(next) as (keyof LoadingView)[]).some(
      (key) => next[key] !== view[key],
    );
    Object.assign(view, next);
    if (changed) deps.onChange({ ...view });
  };
  const stop = (handle: ReturnType<typeof setTimeout> | undefined) => {
    if (handle !== undefined) deps.clearTimeout(handle);
  };
  const dispose = () => {
    stop(show);
    stop(hide);
    stop(fail);
    show = hide = fail = undefined;
  };

  return {
    dispose,
    done() {
      stop(show);
      stop(fail);
      show = fail = undefined;
      if (!view.skeleton) return;
      const left = timing.minShown - (deps.now() - shownAt);
      if (left <= 0) {
        set({ skeleton: false });
        return;
      }
      stop(hide);
      hide = deps.setTimeout(() => {
        hide = undefined;
        set({ skeleton: false });
      }, left);
    },
    start(options = {}) {
      dispose();
      set({ timedOut: false });
      if (options.atOnce && !view.skeleton) {
        // Up from the first frame, nothing flashes: it may go at once.
        shownAt = deps.now() - timing.minShown;
        set({ skeleton: true });
      }
      // A skeleton still up from the last wait stays, and keeps counting
      // its time on screen from when it appeared.
      if (!view.skeleton) {
        show = deps.setTimeout(() => {
          show = undefined;
          shownAt = deps.now();
          set({ skeleton: true });
        }, timing.delay);
      }
      fail = deps.setTimeout(() => {
        fail = undefined;
        stop(show);
        show = undefined;
        set({ skeleton: false, timedOut: true });
      }, timing.timeout);
    },
  };
}
