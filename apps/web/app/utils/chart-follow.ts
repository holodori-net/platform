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

/** Below this much of the track in view, the visitor looks at something else. */
const MIN_SEEN = 120;

/**
 * How far the page is from holding the playhead in the middle of the view
 * (px, positive is down). Zero while the chart is out of view, unless asked.
 */
export function followOffset(view: FollowView, force = false): number {
  const { bottom, line, top, trackBottom, trackTop } = view;
  const height = bottom - top;
  if (height <= 0) return 0;
  const seen = Math.min(bottom, trackBottom) - Math.max(top, trackTop);
  if (!force && seen < Math.min(MIN_SEEN, height)) return 0;
  return line - (top + bottom) / 2;
}

/** Roughly the time (s) it takes to catch up after a jump. */
const SMOOTH_TIME = 0.22;

/**
 * Follows a moving position exactly, and glides to it when it jumps: to the
 * next column, after a seek or on the way back to the playhead. What is left
 * of a jump shrinks like a critically damped spring.
 */
export class SmoothFollow {
  private left = 0;
  private speed = 0;
  private target: null | number = null;

  reset() {
    this.left = 0;
    this.speed = 0;
    this.target = null;
  }

  /**
   * Where to be now.
   * @param target where to be in the end
   * @param actual where it is
   * @param seconds since the last call
   * @param jump a change of the target larger than this is glided over
   */
  next(target: number, actual: number, seconds: number, jump: number): number {
    if (this.target === null || Math.abs(target - this.target) > jump)
      this.left = actual - target;
    this.target = target;
    const omega = 2 / SMOOTH_TIME;
    const decay = Math.exp(-omega * seconds);
    const pull = (this.speed + omega * this.left) * seconds;
    this.speed = (this.speed - omega * pull) * decay;
    this.left = (this.left + pull) * decay;
    return target + this.left;
  }
}
