import { lightToken, memberThemeRule } from '../../app/utils/member-theme';
import {
  chosenTheme,
  defaultIconMember,
  siteManifestColors,
  type ThemeIconImages,
  themeIcons,
  webManifest,
} from '../../app/utils/site-icon';

/**
 * The web app manifest (P1Icon). Its address stays the same; it carries the
 * icons and colours of the theme the visitor chose (the `hd_prefs` cookie),
 * else the default member's icons and the site's own colours.
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event);
  const chosen = chosenTheme(getCookie(event, 'hd_prefs'));
  const member = chosen ?? defaultIconMember;
  const read = { baseURL: config.apiInternal, retry: 0, timeout: 3000 };
  const [detail, css] = await Promise.all([
    $fetch<{ theme?: null | { images?: ThemeIconImages } }>(
      `/members/${member}`,
      { ...read, query: { game: 'cht' } },
    ).catch(() => null),
    chosen
      ? $fetch<string>(`/themes/${chosen}.css`, {
          ...read,
          responseType: 'text',
        }).catch(() => null)
      : null,
  ]);
  const base = config.public.assetsBase.replace(/\/+$/, '');
  const asset = (path: null | string | undefined) =>
    path ? `${base}/${path}` : null;
  const rule = chosen && css ? memberThemeRule(css, `${chosen}-light`) : null;
  setHeader(event, 'Content-Type', 'application/manifest+json');
  // It differs by visitor, so no shared cache may keep it.
  setHeader(event, 'Cache-Control', 'private, no-cache');
  setHeader(event, 'Vary', 'Cookie');
  return webManifest(themeIcons(detail?.theme?.images, asset), {
    background: lightToken(rule, 'canvas') ?? siteManifestColors.background,
    theme: lightToken(rule, 'header') ?? siteManifestColors.theme,
  });
});
