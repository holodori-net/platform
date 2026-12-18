/** One custom property declaration, with nothing that could close the rule. */
const declaration = /^--[a-z0-9-]+:\s*[^;{}<>]+;$/;

/**
 * Picks one theme's rule out of the stylesheet the API serves for a member
 * (`/themes/{id}.css`) and returns it as a rule for the `html` element.
 *
 * The stylesheet keys its rules by `[data-theme]` alone, which ties with the
 * site's own `:root` tokens and so depends on which sheet loads last. A rule
 * on `html[data-theme]` wins wherever it sits.
 * @param css - The stylesheet text.
 * @param theme - The theme name, such as `chr-00017-light`.
 * @returns The rule, or `null` when the stylesheet has no such theme.
 */
export function memberThemeRule(css: string, theme: string): string | null {
  const start = css.indexOf(`[data-theme='${theme}']`);
  if (start === -1) return null;
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  if (open === -1 || close === -1) return null;
  const declarations = css
    .slice(open + 1, close)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => declaration.test(line));
  if (declarations.length === 0) return null;
  return `html[data-theme='${theme}']{${declarations.join('')}}`;
}

/** The header color of the site's own theme, which the browser's bars take. */
export const siteHeaderColors = { dark: '#2c191b', light: '#ffeaec' };

/**
 * The header colors of a member's light and dark rules, as `memberThemeRule`
 * returns them, falling back to the site's own where a rule has none.
 * @param rule - The member's rules, or null for the site's own theme.
 * @returns The light and dark header colors.
 */
export function headerColors(rule: null | string): {
  dark: string;
  light: string;
} {
  const colors = { ...siteHeaderColors };
  for (const [, variant, color] of (rule ?? '').matchAll(
    /html\[data-theme='[^']*-(light|dark)'\]\{[^}]*?--header:\s*([^;}]+);/g,
  )) {
    colors[variant as 'dark' | 'light'] = color!.trim();
  }
  return colors;
}

/**
 * A token of a member theme's light variant, out of the rule
 * `memberThemeRule` returns, such as `canvas` or `header`.
 * @param rule - The member's rules, or null.
 * @param token - The token's name without the leading `--`.
 * @returns The value, or null when the rule has none.
 */
export function lightToken(rule: null | string, token: string): null | string {
  const light = /html\[data-theme='[^']*-light'\]\{([^}]*)\}/.exec(rule ?? '');
  const value = new RegExp(`--${token}:\\s*([^;}]+);`).exec(light?.[1] ?? '');
  return value?.[1]?.trim() ?? null;
}
