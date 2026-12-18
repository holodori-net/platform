/**
 * The bar along the top of the header while a navigation waits for the new
 * page (P1NavPending): its code still downloading, or a page that waits for
 * its data before it switches. Nothing shows for a navigation that ends
 * within `delay`; once up, the bar trickles toward 90%, and when the new page
 * shows it fills to 100% and fades out over `finish`.
 */
export interface NavProgressTiming {
  delay: number;
  finish: number;
}

export const navProgressTiming: NavProgressTiming = {
  delay: 150,
  // 150ms to fill, then 200ms to fade.
  finish: 350,
};

/**
 * `idle`: nothing drawn. `waiting`: the bar is up and trickles. `done`: it
 * fills and fades out.
 */
export type NavProgressPhase = 'done' | 'idle' | 'waiting';

export interface NavProgressDeps {
  clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
  /** Called with the new phase whenever it changes. */
  onChange: (phase: NavProgressPhase) => void;
  setTimeout: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
}

export interface NavProgressController {
  /** Stops every timer. */
  dispose(): void;
  /** The new page shows, or the navigation failed or was cancelled. */
  end(): void;
  /** A navigation starts; one that starts while another waits restarts it. */
  start(): void;
}

export function createNavProgress(
  deps: NavProgressDeps,
  timing: NavProgressTiming = navProgressTiming,
): NavProgressController {
  let phase: NavProgressPhase = 'idle';
  let timer: ReturnType<typeof setTimeout> | undefined;

  const set = (next: NavProgressPhase) => {
    if (next === phase) return;
    phase = next;
    deps.onChange(next);
  };
  const stop = () => {
    if (timer !== undefined) deps.clearTimeout(timer);
    timer = undefined;
  };

  return {
    dispose: stop,
    end() {
      stop();
      if (phase !== 'waiting') return set('idle');
      set('done');
      timer = deps.setTimeout(() => {
        timer = undefined;
        set('idle');
      }, timing.finish);
    },
    start() {
      stop();
      // A bar still filling from the last navigation starts over.
      if (phase === 'done') set('idle');
      if (phase === 'waiting') return;
      timer = deps.setTimeout(() => {
        timer = undefined;
        set('waiting');
      }, timing.delay);
    },
  };
}
