import type { GameLocale, SiteLocale } from './locales.ts';

/** The pages under `/{site}/{game}/`, which also answer without locales. */
const unlocalized =
  /^\/(?:about|account|cards|changelog|login|members|music|privacy|search|terms)(?:\/[^/]+)*\/?$/;

/**
 * Where a page address without locales (`/cards`, `/music/m0001`) goes: the
 * same page in the visitor's locales. Null for any other address.
 * @param path - The request path, without the query.
 * @param entry - The visitor's locales.
 */
export function entryRedirect(
  path: string,
  entry: () => { game: GameLocale; site: SiteLocale },
): null | string {
  if (!unlocalized.test(path)) return null;
  const { game, site } = entry();
  return `/${site}/${game}${path}`;
}
