// The theme colours a share image is drawn in (rules-sharecolours): the
// site's own theme by default, a member's theme for the images that belong
// to one member, and the visitor's theme for a download.

export const ogModes = ['light', 'dark'] as const;
export type OgMode = (typeof ogModes)[number];

/** The theme tokens the images use, as `GET /themes` names them. */
export const ogPaletteTokens = [
  'action',
  'attr-cute',
  'attr-happy',
  'attr-pure',
  'border',
  'border-control',
  'brand-subtle',
  'canvas',
  'surface',
  'surface-raised',
  'surface-sunken',
  'text',
  'text-brand',
  'text-muted',
] as const;
export type OgPaletteToken = (typeof ogPaletteTokens)[number];

export type OgPalette = Record<OgPaletteToken, string> & { mode: OgMode };

/**
 * The site's own theme, the official colours (packages/ui/styles/tokens.css,
 * which a test keeps this in step with).
 */
export const defaultOgPalettes: Record<OgMode, OgPalette> = {
  dark: {
    action: '#d6324f',
    'attr-cute': '#ff7eb6',
    'attr-happy': '#ffc247',
    'attr-pure': '#6fb7ff',
    border: '#57454a',
    'border-control': '#a08e92',
    'brand-subtle': '#5a2533',
    canvas: '#261a1d',
    mode: 'dark',
    surface: '#382a2e',
    'surface-raised': '#45363a',
    'surface-sunken': '#1d1316',
    text: '#fff4f4',
    'text-brand': '#ff8a96',
    'text-muted': '#d4c4c7',
  },
  light: {
    action: '#d6324f',
    'attr-cute': '#ff7eb6',
    'attr-happy': '#ffc247',
    'attr-pure': '#6fb7ff',
    border: '#e2d8d8',
    'border-control': '#817878',
    'brand-subtle': '#ffe6e7',
    canvas: '#fff8f9',
    mode: 'light',
    surface: '#ffffff',
    'surface-raised': '#fff4f4',
    'surface-sunken': '#f5eaea',
    text: '#3e3536',
    'text-brand': '#b7113a',
    'text-muted': '#6a6161',
  },
};

/** `GET /themes`: each member's tokens, light and dark. */
export interface ThemesResponse {
  themes: Record<string, Partial<Record<OgMode, Record<string, string>>>>;
}

const hex = /^#[\da-f]{6}$/i;

/**
 * A member's palette in one mode, from their theme's tokens; any token the
 * theme lacks (or a member without a theme) takes the site's own colour.
 */
export function ogPalette(
  tokens: Partial<Record<string, string>> | null | undefined,
  mode: OgMode,
): OgPalette {
  const palette: OgPalette = { ...defaultOgPalettes[mode] };
  for (const name of ogPaletteTokens) {
    const value = tokens?.[name];
    if (value && hex.test(value)) palette[name] = value.toLowerCase();
  }
  return palette;
}

/** `#rrggbb` with an alpha byte, such as a 15% shadow of the brand colour. */
export function withAlpha(color: string, alpha: number): string {
  return `${color}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;
}
