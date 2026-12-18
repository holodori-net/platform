// Layout rules for rendered pages, as pure functions over measured boxes so
// they can be tested without a browser. `run.mjs` measures the boxes.

/**
 * @typedef {{ top: number, right: number, bottom: number, left: number }} Box
 * @typedef {{ name: string, box: Box }} Named
 * @typedef {{
 *   viewportWidth: number,
 *   scrollWidth: number,
 *   stacked: boolean,
 *   blocks: Named[],
 *   targets: Named[],
 * }} Measurement
 */

/** The smallest gap between page-level blocks: P1 designs use 20px, phones 16px. */
export const minBlockGap = 16;
/** The smallest tap target side (WCAG 2.2 target size, level AA). */
export const minTargetSize = 24;

/**
 * @param {Box} a
 * @param {Box} b
 */
function overlapArea(a, b) {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Every rule a page breaks, as readable messages; an empty list passes.
 *
 * - The page lays out its blocks with `.page-stack`, so the gaps below apply.
 * - The page must not scroll sideways.
 * - Page-level blocks (header, each block of the page, footer), in the order
 *   they appear, must not overlap and must be at least `minBlockGap` apart.
 * - Tap targets must not overlap one another and must be at least
 *   `minTargetSize` in both directions.
 *
 * @param {Measurement} m
 * @returns {string[]}
 */
export function layoutProblems(m) {
  const problems = [];
  if (!m.stacked) {
    problems.push('the page does not lay out its blocks with .page-stack');
  }
  if (m.scrollWidth > m.viewportWidth) {
    problems.push(
      `scrolls sideways: content is ${m.scrollWidth}px wide in a ${m.viewportWidth}px viewport`,
    );
  }
  const blocks = [...m.blocks].sort((a, b) => a.box.top - b.box.top);
  for (let i = 1; i < blocks.length; i++) {
    const above = /** @type {Named} */ (blocks[i - 1]);
    const below = /** @type {Named} */ (blocks[i]);
    const gap = Math.round(below.box.top - above.box.bottom);
    if (gap < 0) {
      problems.push(`${above.name} and ${below.name} overlap by ${-gap}px`);
    } else if (gap < minBlockGap) {
      problems.push(
        `${above.name} and ${below.name} are ${gap}px apart (at least ${minBlockGap}px)`,
      );
    }
  }
  for (let i = 0; i < m.targets.length; i++) {
    const a = /** @type {Named} */ (m.targets[i]);
    const width = Math.round(a.box.right - a.box.left);
    const height = Math.round(a.box.bottom - a.box.top);
    if (width < minTargetSize || height < minTargetSize) {
      problems.push(
        `${a.name} is ${width}×${height}px (tap targets need ${minTargetSize}×${minTargetSize}px)`,
      );
    }
    for (let j = i + 1; j < m.targets.length; j++) {
      const b = /** @type {Named} */ (m.targets[j]);
      // Sub-pixel rounding lets neighbours touch; only real overlap counts.
      if (overlapArea(a.box, b.box) >= 4) {
        problems.push(`${a.name} and ${b.name} overlap`);
      }
    }
  }
  return problems;
}
