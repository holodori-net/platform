import {
  type GameLocale,
  gameLocales,
  isGameLocale,
  isSiteLocale,
  type SiteLocale,
  siteLocales,
} from '@holodori/game-data/language';

export {
  type GameLocale,
  gameLocales,
  isGameLocale,
  isSiteLocale,
  type SiteLocale,
  siteLocales,
};

export const defaultSiteLocale: SiteLocale = 'ja';
export const defaultGameLocale: GameLocale = 'jpn';

/** The `lang` attribute for each site locale. */
export const siteLanguageTags: Record<SiteLocale, string> = {
  en: 'en',
  ja: 'ja',
  'zh-TW': 'zh-Hant-TW',
};

/** The Open Graph `og:locale` for each site locale. */
export const ogLocales: Record<SiteLocale, string> = {
  en: 'en_US',
  ja: 'ja_JP',
  'zh-TW': 'zh_TW',
};

/** Names in a row, with the comma of the site locale. */
export const joinNames = (site: SiteLocale, names: string[]) =>
  names.join(site === 'en' ? ', ' : '、');

/** The `lang` attribute for game text in each game locale. */
export const gameLanguageTags: Record<GameLocale, string> = {
  chs: 'zh-Hans-CN',
  cht: 'zh-Hant-TW',
  eng: 'en',
  ind: 'id',
  jpn: 'ja',
  kor: 'ko',
};

/** The game locale that matches a site locale best, for first visits. */
export const gameLocaleForSite: Record<SiteLocale, GameLocale> = {
  en: 'eng',
  ja: 'jpn',
  'zh-TW': 'cht',
};

/** The language tags of an Accept-Language header, in order, lower case. */
function acceptedTags(header: string | undefined): string[] {
  return (header ?? '')
    .split(',')
    .map((part) => part.split(';')[0]!.trim().toLowerCase().replace('_', '-'))
    .filter(Boolean);
}

/** Picks a site locale from an Accept-Language header. */
export function siteLocaleFromAcceptLanguage(
  header: string | undefined,
): SiteLocale {
  for (const tag of acceptedTags(header)) {
    if (tag.startsWith('ja')) return 'ja';
    if (tag.startsWith('zh')) return 'zh-TW';
    if (tag.startsWith('en')) return 'en';
  }
  return defaultSiteLocale;
}

/** Simplified Chinese: the script, or a region that writes it. */
const simplifiedChinese = /^zh-(?:hans|cn|sg|my)(?:-|$)/;

/**
 * Picks a game locale from an Accept-Language header: the first language the
 * game has, Korean and Indonesian included, or none.
 */
export function gameLocaleFromAcceptLanguage(
  header: string | undefined,
): GameLocale | null {
  for (const tag of acceptedTags(header)) {
    const language = tag.split('-')[0];
    if (language === 'ja') return 'jpn';
    if (language === 'en') return 'eng';
    if (language === 'ko') return 'kor';
    if (language === 'id' || language === 'in') return 'ind';
    if (language === 'zh') return simplifiedChinese.test(tag) ? 'chs' : 'cht';
  }
  return null;
}

/**
 * The locales an entry address (`/`, or a page address without locales)
 * goes to: the ones the visitor last chose, else picked from their languages.
 */
export function entryLocales(
  header: string | undefined,
  saved: { game: GameLocale | null; site: null | SiteLocale },
): { game: GameLocale; site: SiteLocale } {
  const site = saved.site ?? siteLocaleFromAcceptLanguage(header);
  const game =
    saved.game ??
    gameLocaleFromAcceptLanguage(header) ??
    gameLocaleForSite[site];
  return { game, site };
}
