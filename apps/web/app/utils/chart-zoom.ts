/** How far the chart is stretched: 1 draws the columns at their usual height. */
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 5;
/** Where the buttons and a mouse wheel stop. */
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5];

/** The next stop: 1 makes the columns taller, -1 shorter. */
export function stepZoom(zoom: number, direction: -1 | 1): number {
  return direction === 1
    ? (ZOOMS.find((one) => one > zoom + 0.001) ?? MAX_ZOOM)
    : (ZOOMS.findLast((one) => one < zoom - 0.001) ?? MIN_ZOOM);
}

/** A pinch stops anywhere, in whole percents, and settles at 100%. */
export function pinchZoom(zoom: number): number {
  if (Math.abs(zoom - 1) < 0.04) return 1;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) * 100) / 100;
}

/**
 * Adds up the small wheel events of a trackpad pinch, which only together
 * make a step. A notch of a mouse wheel is a step of its own.
 */
export class WheelSteps {
  private at = 0;
  private sum = 0;

  /** The step this event makes, or 0. */
  add(deltaY: number, now: number): -1 | 0 | 1 {
    if (now - this.at > 400 || this.sum * deltaY < 0) this.sum = 0;
    this.at = now;
    this.sum += deltaY;
    if (Math.abs(deltaY) < 40 && Math.abs(this.sum) < 12) return 0;
    this.sum = 0;
    return deltaY < 0 ? 1 : -1;
  }
}
