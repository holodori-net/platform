import { type MessageKey, translate } from '@holodori/og/messages';

import {
  defaultGameLocale,
  defaultSiteLocale,
  type GameLocale,
  isGameLocale,
  isSiteLocale,
  type SiteLocale,
} from '~/utils/locales';

/** The site and game locales of the current route, with path and text helpers. */
export function useSite() {
  const route = useRoute();
  // The error page has no matched route, so its locales come from the path.
  const segment = (index: number) => route.path.split('/')[index] ?? '';
  const site = computed<SiteLocale>(() => {
    const value = String(route.params.site ?? segment(1));
    return isSiteLocale(value) ? value : defaultSiteLocale;
  });
  const game = computed<GameLocale>(() => {
    const value = String(route.params.game ?? segment(2));
    return isGameLocale(value) ? value : defaultGameLocale;
  });
  /** A path under the current locales, such as `path('/cards')`. */
  const path = (rest = '/') =>
    `/${site.value}/${game.value}${rest === '/' ? '/' : rest}`;
  const t = (key: MessageKey, params?: Record<string, number | string>) =>
    translate(site.value, key, params);
  return { game, path, site, t };
}
