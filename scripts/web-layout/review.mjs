// The review page of a layout run: every state next to its design, with its
// problems and known gaps. Shared by `run.mjs` and `merge.mjs`.

/** The narrowest width the desktop (P1) designs are drawn for. */
export const designMinWidth = 1280;

/**
 * @typedef {{
 *   index: number,
 *   key: string,
 *   scenario: string,
 *   width: number,
 *   design: string | null,
 * }} Pair
 */

/**
 * @param {{
 *   pairs: Pair[],
 *   report: Record<string, string[]>,
 *   todo: Record<string, string[]>,
 * }} run
 */
export function reviewPage({ pairs, report, todo }) {
  /** @param {string} text */
  const esc = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const rows = pairs
    .map(({ design, key, scenario, width }) => {
      const notes = [
        ...(report[key] ?? []).map((p) => `<li class="bad">${esc(p)}</li>`),
        ...(todo[key] ?? []).map((p) => `<li>TODO: ${esc(p)}</li>`),
      ].join('');
      const ref = design
        ? `<img src="${key}.design.png" alt=""><p>${esc(design)}</p>`
        : `<p class="none">No design at this width${width < designMinWidth ? ' (the P1 designs are desktop layouts)' : ''}.</p>`;
      return `<tr><th>${esc(scenario)}<br>${width}px<ul>${notes}</ul></th><td><img src="${key}.png" alt=""></td><td>${ref}</td></tr>`;
    })
    .join('\n');
  return `<!doctype html><meta charset="utf-8"><title>web layout review</title>
<style>body{font:14px system-ui;margin:16px}table{border-collapse:collapse}th,td{vertical-align:top;border-top:1px solid #ccc;padding:8px}th{text-align:left;width:220px}img{max-width:640px;border:1px solid #ddd}.bad{color:#b00}.none{color:#666;width:320px}</style>
<h1>Web layout review</h1><table><tr><th>State</th><th>Site</th><th>Design</th></tr>
${rows}</table>`;
}
