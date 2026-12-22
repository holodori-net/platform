/** Site and game languages of the website's addresses, for pages without one. */
const DEFAULT_LOCALES = '/ja/jpn';
const LOCALES = /^\/[a-z]{2}(?:-[A-Z]{2})?\/[a-z]{3}(?=[/?#]|$)/;

/** Where the browser goes after signing in, always on the website itself. */
export interface ReturnTo {
  /** `/{site}/{game}` of the page the person came from. */
  locales: string;
  /** Path, query and hash; null when there is none worth returning to. */
  path: null | string;
}

/**
 * Reads the `return_to` parameter. Anything that is not a page of the website
 * (another host, a scheme, a protocol-relative address) is dropped, and so is
 * the login page itself.
 */
export function readReturnTo(
  value: string | undefined,
  webOrigin: string,
): ReturnTo {
  const none = { locales: DEFAULT_LOCALES, path: null };
  if (!value || value.length > 2000) return none;
  let url: URL;
  try {
    url = new URL(value, webOrigin);
  } catch {
    return none;
  }
  if (url.origin !== webOrigin || url.username || url.password) return none;
  const locales = LOCALES.exec(url.pathname)?.[0] ?? DEFAULT_LOCALES;
  // `//evil.example` can survive as a path, e.g. from "/.//evil.example".
  if (url.pathname.startsWith('//')) return { locales, path: null };
  if (/^\/[^/]+\/[^/]+\/login\/?$/.test(url.pathname))
    return { locales, path: null };
  url.searchParams.delete('signed_in');
  return { locales, path: url.pathname + url.search + url.hash };
}

export const returnUrls = (webOrigin: string) => ({
  /** A sign-in that did not happen: the login page says why. */
  failed(to: ReturnTo, error: 'cancelled' | 'failed'): string {
    const url = new URL(`${to.locales}/login`, webOrigin);
    url.searchParams.set('error', error);
    if (to.path) url.searchParams.set('return_to', to.path);
    return url.href;
  },
  /** The account page of someone new, where linking a game account opens by itself. */
  newAccount: (to: ReturnTo): string =>
    new URL(`${to.locales}/account?bind=1`, webOrigin).href,
  /** The page the person came from, or the home page. */
  signedIn(to: ReturnTo): string {
    if (!to.path) return new URL(`${to.locales}/`, webOrigin).href;
    const url = new URL(webOrigin + to.path);
    url.searchParams.set('signed_in', '1');
    return url.href;
  },
});
