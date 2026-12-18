import {
  type GameLocale,
  isGameLocale,
  isSiteLocale,
  type SiteLocale,
} from '@holodori/game-data/language';

export const colorModes = ['system', 'light', 'dark'] as const;
export type ColorMode = (typeof colorModes)[number];

/** The member whose theme the visitor chose, with what the header draws. */
export interface ThemeChoice {
  /** The member's icon, as a stored asset path. */
  icon: null | string;
  id: string;
}

/** The display settings kept in the `hd_prefs` cookie. */
export interface Prefs {
  /** The game locale last chosen, for the next visit's entry page. */
  game: GameLocale | null;
  /** False once the visitor has turned down installing the site. */
  install: boolean;
  /** Whether a member's page wears that member's theme while it is open. */
  memberAuto: boolean;
  mode: ColorMode;
  /** The site locale last chosen, for the next visit's entry page. */
  site: null | SiteLocale;
  /** Null is the site's own theme. */
  theme: null | ThemeChoice;
}

export const defaultPrefs = (): Prefs => ({
  game: null,
  install: true,
  memberAuto: true,
  mode: 'system',
  site: null,
  theme: null,
});

const memberId = /^chr-[\w-]{1,32}$/;
const assetPath = /^[\w./-]{1,200}$/;

/**
 * Reads stored settings, keeping the defaults where a value is missing or
 * not one the site knows: the cookie is the visitor's to edit.
 * @param raw - The parsed cookie value.
 * @returns Complete, valid settings.
 */
export function parsePrefs(raw: unknown): Prefs {
  const prefs = defaultPrefs();
  if (typeof raw !== 'object' || raw === null) return prefs;
  const value = raw as Record<string, unknown>;
  if ((colorModes as readonly unknown[]).includes(value.mode))
    prefs.mode = value.mode as ColorMode;
  if (typeof value.install === 'boolean') prefs.install = value.install;
  if (typeof value.memberAuto === 'boolean')
    prefs.memberAuto = value.memberAuto;
  if (typeof value.site === 'string' && isSiteLocale(value.site))
    prefs.site = value.site;
  if (typeof value.game === 'string' && isGameLocale(value.game))
    prefs.game = value.game;
  if (typeof value.theme === 'object' && value.theme !== null) {
    const { icon, id } = value.theme as Record<string, unknown>;
    if (typeof id === 'string' && memberId.test(id)) {
      prefs.theme = {
        icon:
          typeof icon === 'string' &&
          assetPath.test(icon) &&
          !icon.includes('..')
            ? icon
            : null,
        id,
      };
    }
  }
  return prefs;
}

/**
 * The `data-theme` value of a page.
 * @param member - The member whose theme applies and has loaded, if any.
 * @param dark - Whether the dark variant applies.
 * @returns Such as `chr-00017-dark`, or `light` for the site's own theme.
 */
export function themeName(member: null | string, dark: boolean): string {
  const variant = dark ? 'dark' : 'light';
  return member ? `${member}-${variant}` : variant;
}

/**
 * The same page under other locales.
 * @param fullPath - The current path with its query and hash.
 * @param site - The site locale to switch to.
 * @param game - The game locale to switch to.
 * @returns The path with its first two segments replaced.
 */
export function localizedPath(
  fullPath: string,
  site: SiteLocale,
  game: GameLocale,
): string {
  const rest = fullPath.replace(/^\/[^/?#]*(?:\/[^/?#]*)?/, '');
  return `/${site}/${game}${rest}`;
}
