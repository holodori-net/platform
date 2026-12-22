/** Everything in viewport pixels. */
export interface FollowView {
  /** The free height the chart is seen in: above the playback bar. */
  bottom: number;
  /** The playhead. */
  line: number;
  top: number;
  trackBottom: number;
  trackTop: number;
}

/** The space kept around the track when it is moved to an edge. */
const PAD = 8;
/** Below this much of the track in view, the visitor looks at something else. */
const MIN_SEEN = 120;
/**
 * The height (share of the view, from the top) the playhead is held at: about
 * 35% from the bottom, as the page trails it by a few pixels.
 */
const HOLD = 0.675;

/**
 * How far the page is from where it should be (px, positive is down). The
 * playhead climbs the resting page until it reaches `HOLD`; from there the
 * page goes up with it and holds it at that height, until the top of the
 * track shows. It never goes past the track, so one that fits stays still.
 */
export function followOffset(view: FollowView, force = false): number {
  const { bottom, line, top, trackBottom, trackTop } = view;
  const height = bottom - top;
  if (height <= 0) return 0;
  const seen = Math.min(bottom, trackBottom) - Math.max(top, trackTop);
  if (!force && seen < Math.min(MIN_SEEN, height)) return 0;
  if (trackBottom - trackTop <= height) {
    // The whole track fits: just bring it into view.
    if (trackTop < top) return trackTop - top;
    return Math.max(0, trackBottom - bottom);
  }
  const toTop = trackTop - top - PAD;
  const toBottom = trackBottom - bottom + PAD;
  const wanted = line - (top + height * HOLD);
  return Math.min(toBottom, Math.max(toTop, wanted));
}

/** Roughly the time (s) the page takes to catch up. */
const SMOOTH_TIME = 0.22;

/**
 * Moves towards a target that itself moves, without a sudden start or stop
 * (a critically damped spring).
 */
export class SmoothMove {
  private speed = 0;

  reset() {
    this.speed = 0;
  }

  /** The part of `offset` to move in the next `seconds`. */
  step(offset: number, seconds: number): number {
    const omega = 2 / SMOOTH_TIME;
    const decay = Math.exp(-omega * seconds);
    const pull = (this.speed - omega * offset) * seconds;
    this.speed = (this.speed - omega * pull) * decay;
    return offset + (pull - offset) * decay;
  }
}
