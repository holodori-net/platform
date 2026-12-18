import { entryRedirect } from '../../app/utils/entry-urls';
import { entryLocales } from '../../app/utils/locales';
import { defaultPrefs, parsePrefs } from '../../app/utils/prefs';

/** The settings in the `hd_prefs` cookie, read as it is or URL-encoded. */
function savedPrefs(cookie: string | undefined) {
  if (!cookie) return defaultPrefs();
  try {
    return parsePrefs(
      JSON.parse(cookie.startsWith('{') ? cookie : decodeURIComponent(cookie)),
    );
  } catch {
    return defaultPrefs();
  }
}

/**
 * Sends page addresses without locales (`/cards`, `/members/chr-00001`) to
 * the same page in the visitor's locales: the ones last chosen, else picked
 * from Accept-Language (link preview bots get Japanese unless they ask).
 */
export default defineEventHandler((event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return;
  const url = getRequestURL(event);
  const location = entryRedirect(url.pathname, () =>
    entryLocales(
      getRequestHeader(event, 'accept-language'),
      savedPrefs(getCookie(event, 'hd_prefs')),
    ),
  );
  if (!location) return;
  // It depends on the visitor, so no shared cache may keep it.
  setHeader(event, 'Cache-Control', 'private, no-cache');
  setHeader(event, 'Vary', 'Accept-Language, Cookie');
  return sendRedirect(event, `${location}${url.search}`, 302);
});
