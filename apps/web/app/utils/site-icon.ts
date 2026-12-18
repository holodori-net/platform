/**
 * The site and app icons (P1Icon): the 4-star card thumbnail of the member
 * whose theme shows, as the header logo, the favicon, the Apple touch icon
 * and the installed app's icons. The asset pipeline makes the sized icons;
 * the site's own copies of the default member's stand in until they exist.
 *
 * Nothing here reaches `@holodori/game-data`: the manifest's server route
 * uses it, and the server build does not carry that package.
 */

/** The member whose icons show while no member theme does (櫻巫女). */
export const defaultIconMember = 'chr-00015';

/** A theme's images, as `GET /members/{id}` gives them under `theme`. */
export interface ThemeIconImages {
  icon192?: null | string;
  icon32?: null | string;
  icon512?: null | string;
  iconApple?: null | string;
  iconLogo?: null | string;
  iconMaskable192?: null | string;
  iconMaskable512?: null | string;
  logo?: null | string;
}

/** The site's own icons of the default member, in `public/`. */
export const siteIcons = {
  apple: '/apple-touch-icon.png',
  icon32: '/favicon-32.png',
  icon192: '/icon-192.png',
  icon512: '/icon-512.png',
  logo: '/logo-64.png',
  maskable192: '/icon-maskable-192.png',
  maskable512: '/icon-maskable-512.png',
} as const;

export type SiteIcons = Record<keyof typeof siteIcons, string>;

/**
 * The icons of a theme as URLs. A theme without its sized icons yet (data
 * built before them) uses its logo where a picture will do, and the site's
 * own icons where a size matters.
 * @param images - The theme's images; null when unknown.
 * @param asset - Turns a stored path into a URL.
 */
export function themeIcons(
  images: null | ThemeIconImages | undefined,
  asset: (path: null | string | undefined) => null | string,
): SiteIcons {
  const logo = asset(images?.logo);
  return {
    apple: asset(images?.iconApple) ?? siteIcons.apple,
    icon32: asset(images?.icon32) ?? logo ?? siteIcons.icon32,
    icon192: asset(images?.icon192) ?? siteIcons.icon192,
    icon512: asset(images?.icon512) ?? siteIcons.icon512,
    logo: asset(images?.iconLogo) ?? logo ?? siteIcons.logo,
    maskable192: asset(images?.iconMaskable192) ?? siteIcons.maskable192,
    maskable512: asset(images?.iconMaskable512) ?? siteIcons.maskable512,
  };
}

const memberId = /^chr-[\w-]{1,32}$/;

/**
 * The member whose theme the visitor chose, read from the raw `hd_prefs`
 * cookie the way `parsePrefs` reads it.
 * @param cookie - The cookie's value: JSON, URL-encoded or not.
 * @returns The member's id, or null for the site's own theme.
 */
export function chosenTheme(cookie: string | undefined): null | string {
  if (!cookie) return null;
  try {
    // Read as it is, or still URL-encoded.
    const value = JSON.parse(
      cookie.startsWith('{') ? cookie : decodeURIComponent(cookie),
    ) as unknown;
    const id = (value as { theme?: { id?: unknown } } | null)?.theme?.id;
    return typeof id === 'string' && memberId.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** The installed app's colours: the theme's canvas and header, light mode. */
export interface ManifestColors {
  background: string;
  theme: string;
}

/** The site's own colours (`--canvas` and `--header`, light). */
export const siteManifestColors: ManifestColors = {
  background: '#fff8f9',
  theme: '#ffeaec',
};

/**
 * The web app manifest of a theme.
 * @param icons - The theme's icons.
 * @param colors - The theme's colours.
 */
export function webManifest(icons: SiteIcons, colors: ManifestColors) {
  const icon = (src: string, size: number, purpose: 'any' | 'maskable') => ({
    purpose,
    sizes: `${size}x${size}`,
    src,
    type: 'image/png',
  });
  return {
    background_color: colors.background,
    description: 'An unofficial hololive Dreams database.',
    display: 'standalone',
    icons: [
      icon(icons.icon192, 192, 'any'),
      icon(icons.icon512, 512, 'any'),
      icon(icons.maskable192, 192, 'maskable'),
      icon(icons.maskable512, 512, 'maskable'),
    ],
    id: '/',
    name: 'holodori-net',
    scope: '/',
    short_name: 'holodori-net',
    start_url: '/',
    theme_color: colors.theme,
  };
}
