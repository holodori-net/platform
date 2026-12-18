/**
 * Member theme generator: turns a member's four official colours into the
 * semantic colour tokens of `@holodori/ui`, for light and dark mode.
 *
 * Colours are built in OKLCH on a scale of fixed lightness steps, so the same
 * token has the same lightness in every theme, and are checked for contrast:
 * a theme that cannot reach the required contrast is an error, never shipped.
 */

export interface ThemeColors {
  /** Main colour: neutrals, header and the subtle brand surfaces take its hue. */
  color1: string;
  /** Decoration only. */
  color2: string;
  /** Decoration only. */
  color3: string;
  /** Button colour: actions, links and the focus ring take its hue. */
  color4: string;
}

export const themeModes = ['light', 'dark'] as const;
export type ThemeMode = (typeof themeModes)[number];

/** The tokens in the order `@holodori/ui` lists them. */
export const themeTokenNames = [
  'canvas',
  'surface',
  'surface-raised',
  'surface-sunken',
  'header',
  'brand-subtle',
  'brand-muted',
  'text',
  'text-muted',
  'text-brand',
  'action',
  'action-hover',
  'action-active',
  'on-action',
  'border',
  'border-control',
  'focus-ring',
  'decor-brand',
  'decor-accent-1',
  'decor-accent-2',
  'diff-easy',
  'diff-normal',
  'diff-hard',
  'diff-expert',
  'song-original',
  'song-cover',
  'attr-cute',
  'attr-pure',
  'attr-happy',
  'rarity-star',
  'on-game',
  'success',
  'warning',
  'danger',
  'info',
  'overlay',
  'shadow-1',
  'shadow-2',
] as const;
export type ThemeTokenName = (typeof themeTokenNames)[number];
export type ThemeTokens = Record<ThemeTokenName, string>;
export type MemberThemeTokens = Record<ThemeMode, ThemeTokens>;

/** `data/{mv}/themes.json`: the tokens of every member that has a theme, by member id. */
export interface ThemesPayload {
  themes: Record<string, MemberThemeTokens>;
}

/** Tokens that do not depend on the member: game colours, status, elevation. */
const fixed = {
  dark: {
    'attr-cute': '#ff7eb6',
    'attr-happy': '#ffc247',
    'attr-pure': '#6fb7ff',
    danger: '#ff8f8f',
    'diff-easy': '#4fdb95',
    'diff-expert': '#9a93ff',
    'diff-hard': '#fd93b6',
    'diff-normal': '#ffbb54',
    info: '#7ab4ff',
    'on-action': '#ffffff',
    'on-game': '#16131a',
    overlay: '#000000b3',
    'rarity-star': '#ffc83d',
    'shadow-1': '0 1px 2px #00000059, 0 4px 12px #00000040',
    'shadow-2': '0 8px 24px #00000080',
    'song-cover': '#ffcd75',
    'song-original': '#a4e6ff',
    success: '#5fd39a',
    warning: '#f0b84a',
  },
  light: {
    'attr-cute': '#ff7eb6',
    'attr-happy': '#ffc247',
    'attr-pure': '#6fb7ff',
    danger: '#c0262d',
    'diff-easy': '#4fdb95',
    'diff-expert': '#9a93ff',
    'diff-hard': '#fd93b6',
    'diff-normal': '#ffbb54',
    info: '#1f63b8',
    'on-action': '#ffffff',
    'on-game': '#16131a',
    overlay: '#16131a99',
    'rarity-star': '#f0a800',
    'shadow-1': '0 1px 2px #2a161a14, 0 2px 8px #2a161a0f',
    'shadow-2': '0 8px 28px #2a161a1f',
    'song-cover': '#ffcd75',
    'song-original': '#a4e6ff',
    success: '#1d7a4a',
    warning: '#8a5a00',
  },
} as const;

// --- Colour maths (sRGB <-> OKLCH, WCAG contrast) -----------------------------

type Triple = readonly [number, number, number];

const toLinear = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const fromLinear = (value: number) =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

function parseHex(hex: string): Triple {
  const match = /^#?([\da-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Invalid colour: ${hex}`);
  const value = Number.parseInt(match[1]!, 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** Lightness (0–1), chroma and hue (degrees) of a hex colour. */
export function hexToOklch(hex: string): { c: number; h: number; l: number } {
  const [r, g, b] = parseHex(hex).map(toLinear) as unknown as Triple;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    c: Math.hypot(a, bb),
    h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
  };
}

function oklchToLinear(l: number, c: number, h: number): Triple {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
}

const inGamut = (rgb: Triple) =>
  rgb.every((value) => value >= -1e-6 && value <= 1 + 1e-6);

/**
 * The hex colour of an OKLCH colour. Outside sRGB the chroma is lowered until
 * it fits; lightness and hue are kept, since the scale depends on them.
 */
export function oklchToHex(l: number, c: number, h: number): string {
  let rgb = oklchToLinear(l, c, h);
  if (!inGamut(rgb)) {
    let low = 0;
    let high = c;
    for (let step = 0; step < 24; step++) {
      const middle = (low + high) / 2;
      if (inGamut(oklchToLinear(l, middle, h))) low = middle;
      else high = middle;
    }
    rgb = oklchToLinear(l, low, h);
  }
  return `#${rgb
    .map((value) =>
      Math.round(Math.min(1, Math.max(0, fromLinear(value))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map(toLinear) as unknown as Triple;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio of two opaque hex colours. */
export function contrastRatio(first: string, second: string): number {
  const [high, low] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a,
  ) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

// --- Scales ------------------------------------------------------------------

/** Lightness of the brand scale steps, 200 (light) to 950 (dark). */
const steps = [0.89, 0.82, 0.74, 0.66, 0.58, 0.5, 0.42, 0.34, 0.26] as const;

/** Chroma of the neutrals, which carry only a hint of the member's hue. */
const NEUTRAL_CHROMA = 0.012;
/** Near-grey members still get a visible tint. */
const MIN_CHROMA = 0.02;

/** Chroma tapers toward both ends, so light steps are not garish and dark ones not muddy. */
const taper = (l: number) => 1 - 2.5 * (l - 0.6) ** 2;

function scale(source: string) {
  const { c, h } = hexToOklch(source);
  const chroma = Math.max(c, MIN_CHROMA);
  return {
    at: (l: number) => oklchToHex(l, chroma * taper(l), h),
    fixed: (l: number, c2: number) => oklchToHex(l, c2, h),
  };
}

// --- Tokens ------------------------------------------------------------------

const TEXT = 4.5;
const CONTROL = 3;

/**
 * The first step of the scale from `from` onward, toward darker steps, whose
 * colour reaches `ratio` on every ground: the lightness it was found at.
 */
function firstPassing(
  what: string,
  at: (l: number) => string,
  from: number,
  ratio: number,
  grounds: readonly string[],
): number {
  for (const l of steps.slice(steps.indexOf(from as never))) {
    const colour = at(l);
    if (grounds.every((ground) => contrastRatio(colour, ground) >= ratio))
      return l;
  }
  throw new Error(
    `No step of the scale gives ${what} a contrast of ${ratio}:1`,
  );
}

function require(
  what: string,
  colour: string,
  ratio: number,
  grounds: Record<string, string>,
): void {
  for (const [name, ground] of Object.entries(grounds)) {
    const found = contrastRatio(colour, ground);
    if (found < ratio)
      throw new Error(
        `${what} (${colour}) on ${name} (${ground}) has a contrast of ${found.toFixed(2)}:1, below ${ratio}:1`,
      );
  }
}

function lightTokens(colors: ThemeColors): ThemeTokens {
  const main = scale(colors.color1);
  const button = scale(colors.color4);
  const neutral = (l: number) => main.fixed(l, NEUTRAL_CHROMA);

  const grounds = {
    canvas: neutral(0.985),
    surface: '#ffffff',
    'surface-raised': neutral(0.976),
    'surface-sunken': neutral(0.946),
    header: main.fixed(0.955, 0.035),
    'brand-subtle': main.at(0.945),
  };
  const onAction = fixed.light['on-action'];

  const next = (l: number, count: number) => {
    const step = steps[steps.indexOf(l as never) + count];
    if (step === undefined)
      throw new Error(`The scale has no step ${count} beyond ${l}`);
    return step;
  };
  const action = firstPassing(
    'the action colour under its label',
    button.at,
    0.58,
    TEXT,
    [onAction],
  );
  const textBrand = firstPassing(
    'brand text',
    button.at,
    0.5,
    TEXT,
    Object.values(grounds),
  );
  const focusRing = firstPassing('the focus ring', button.at, 0.58, CONTROL, [
    grounds.canvas,
    grounds.surface,
  ]);

  const tokens: ThemeTokens = {
    ...fixed.light,
    ...grounds,
    action: button.at(action),
    'action-active': button.at(next(action, 2)),
    'action-hover': button.at(next(action, 1)),
    border: neutral(0.89),
    'border-control': neutral(0.58),
    'brand-muted': main.at(0.89),
    'decor-accent-1': colors.color2.toLowerCase(),
    'decor-accent-2': colors.color3.toLowerCase(),
    'decor-brand': colors.color1.toLowerCase(),
    'focus-ring': button.at(focusRing),
    text: neutral(0.34),
    'text-brand': button.at(textBrand),
    'text-muted': neutral(0.5),
  };
  checkContrast(tokens, grounds);
  return tokens;
}

/**
 * Dark mode lightness of the grounds and neutrals. The grounds sit far enough
 * apart that a card on surface stands off the canvas, and a raised menu off
 * the card.
 */
const darkLightness = {
  border: 0.41,
  'border-control': 0.66,
  canvas: 0.23,
  header: 0.34,
  surface: 0.3,
  'surface-raised': 0.35,
  'surface-sunken': 0.2,
  text: 0.976,
  'text-muted': 0.83,
} as const;
/** Dark neutrals carry more of the member's hue than light ones, or the page reads as plain grey. */
const DARK_NEUTRAL_CHROMA = 0.02;
const DARK_HEADER_CHROMA = 0.033;
/** Separation of neighbouring dark grounds. */
const SURFACE_STEP = 1.2;
const BORDER_STEP = 1.5;

/** Dark brand text starts at this lightness and chroma: a soft tint, not a glare. */
const DARK_TEXT_BRAND = { c: 0.14, l: 0.76 } as const;

/**
 * The darkest colour from `from` upward, in fine steps, that reaches `ratio`
 * on every ground.
 */
function lightestNeeded(
  what: string,
  at: (l: number) => string,
  from: number,
  ratio: number,
  grounds: readonly string[],
): string {
  for (let l = from; l <= 0.98 + 1e-9; l += 0.005) {
    const colour = at(l);
    if (grounds.every((ground) => contrastRatio(colour, ground) >= ratio))
      return colour;
  }
  throw new Error(
    `No lightness gives ${what} a contrast of ${ratio}:1 in dark mode`,
  );
}

function darkTokens(colors: ThemeColors): ThemeTokens {
  const main = scale(colors.color1);
  const button = scale(colors.color4);
  const neutral = (l: number) => main.fixed(l, DARK_NEUTRAL_CHROMA);
  const mainChroma = Math.max(hexToOklch(colors.color1).c, MIN_CHROMA);

  const grounds = {
    canvas: neutral(darkLightness.canvas),
    surface: neutral(darkLightness.surface),
    'surface-raised': neutral(darkLightness['surface-raised']),
    'surface-sunken': neutral(darkLightness['surface-sunken']),
    header: main.fixed(darkLightness.header, DARK_HEADER_CHROMA),
    'brand-subtle': main.fixed(0.34, Math.min(mainChroma * 0.6, 0.08)),
  };
  const onAction = fixed.dark['on-action'];

  // The action fill is the light mode one, under a white label; hover and
  // pressed go darker and lose a little chroma, in smaller steps than light
  // mode so they still read against the dark page.
  const action = firstPassing(
    'the action colour under its label',
    button.at,
    0.58,
    TEXT,
    [onAction],
  );
  const buttonChroma = Math.max(hexToOklch(colors.color4).c, MIN_CHROMA);
  const textBrand = lightestNeeded(
    'brand text',
    (l) => button.fixed(l, Math.min(buttonChroma, DARK_TEXT_BRAND.c)),
    DARK_TEXT_BRAND.l,
    TEXT,
    Object.values(grounds),
  );

  const tokens: ThemeTokens = {
    ...fixed.dark,
    ...grounds,
    action: button.at(action),
    'action-active': button.fixed(
      action - 0.1,
      hexToOklch(button.at(action)).c * 0.85,
    ),
    'action-hover': button.fixed(
      action - 0.045,
      hexToOklch(button.at(action)).c * 0.94,
    ),
    border: neutral(darkLightness.border),
    'border-control': neutral(darkLightness['border-control']),
    'brand-muted': main.fixed(0.42, Math.min(mainChroma * 0.75, 0.1)),
    'decor-accent-1': colors.color2.toLowerCase(),
    'decor-accent-2': colors.color3.toLowerCase(),
    'decor-brand': colors.color1.toLowerCase(),
    'focus-ring': textBrand,
    text: main.fixed(darkLightness.text, NEUTRAL_CHROMA),
    'text-brand': textBrand,
    'text-muted': neutral(darkLightness['text-muted']),
  };
  checkContrast(tokens, grounds);
  require('the surface', tokens.surface, SURFACE_STEP, {
    canvas: tokens.canvas,
  });
  require('the border', tokens.border, BORDER_STEP, {
    surface: tokens.surface,
  });
  return tokens;
}

function checkContrast(
  tokens: ThemeTokens,
  grounds: Record<
    | 'brand-subtle'
    | 'canvas'
    | 'header'
    | 'surface'
    | 'surface-raised'
    | 'surface-sunken',
    string
  >,
): void {
  const { 'brand-subtle': brandSubtle, ...plain } = grounds;
  require('text', tokens.text, TEXT, { ...plain, 'brand-subtle': brandSubtle });
  require('muted text', tokens['text-muted'], TEXT, plain);
  for (const name of ['action', 'action-hover', 'action-active'] as const)
    require(`the label on ${name}`, tokens['on-action'], TEXT, {
      [name]: tokens[name],
    });
  require('the control border', tokens['border-control'], CONTROL, {
    canvas: grounds.canvas,
    surface: grounds.surface,
  });
  require('the focus ring', tokens['focus-ring'], CONTROL, {
    canvas: grounds.canvas,
    surface: grounds.surface,
  });
}

/** The light and dark tokens of one member's theme; throws when contrast cannot be met. */
export function generateThemeTokens(colors: ThemeColors): MemberThemeTokens {
  return {
    dark: darkTokens(colors),
    light: lightTokens(colors),
  };
}

/** The `data-theme` value of a member's theme in one mode. */
export const themeName = (id: string, mode: ThemeMode) => `${id}-${mode}`;

/**
 * The CSS of one member's theme: a block of custom properties per mode,
 * selected by `data-theme="{id}-light"` and `data-theme="{id}-dark"`.
 */
export function renderThemeCss(id: string, tokens: MemberThemeTokens): string {
  return themeModes
    .map((mode) => {
      const lines = themeTokenNames.map(
        (name) => `  --${name}: ${tokens[mode][name]};`,
      );
      return `[data-theme='${themeName(id, mode)}'] {\n${lines.join('\n')}\n}\n`;
    })
    .join('');
}

/** The tokens of every member theme; a member whose colours fail stops the build. */
export function buildThemes(
  themes: readonly (ThemeColors & { id: string })[],
): ThemesPayload {
  return {
    themes: Object.fromEntries(
      themes.map((theme) => {
        try {
          return [theme.id, generateThemeTokens(theme)];
        } catch (error) {
          throw new Error(`The theme of ${theme.id} cannot be generated`, {
            cause: error,
          });
        }
      }),
    ),
  };
}
