import {
  defaultSiteLocale,
  gameLocaleForSite,
  isGameLocale,
  isSiteLocale,
  siteLanguageTags,
  type SiteLocale,
  siteLocales,
} from './locales.ts';

export interface SeoLink {
  href: string;
  hreflang: string;
}

export interface SeoLinks {
  /** The same page in each site language, and `x-default` for the rest. */
  alternates: SeoLink[];
  canonical: string;
}

/**
 * The address search engines should keep for a page, and its language
 * versions (docs/architecture.md, "SEO"): one locale combination is indexed
 * per site language, with the game language that matches it, and every
 * other combination points at the one for its site language. Null for an
 * address outside the locales.
 * @param path - The page's path, with or without a trailing slash.
 * @param origin - The site's origin, such as `https://www.holodori.net`.
 */
export function seoLinks(path: string, origin: string): null | SeoLinks {
  const [, site = '', game = '', ...rest] = path.split('/');
  if (!isSiteLocale(site) || !isGameLocale(game)) return null;
  const tail = rest.filter(Boolean).join('/');
  const url = (locale: SiteLocale) =>
    new URL(`/${locale}/${gameLocaleForSite[locale]}/${tail}`, origin).href;
  return {
    alternates: [
      ...siteLocales.map((locale) => ({
        href: url(locale),
        hreflang: siteLanguageTags[locale],
      })),
      { href: url(defaultSiteLocale), hreflang: 'x-default' },
    ],
    canonical: url(site),
  };
}

/** The ids of the pages the sitemap lists, besides the fixed ones. */
export interface SitemapIds {
  cards: readonly string[];
  members: readonly string[];
  music: readonly string[];
}

const escapeXml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/**
 * The sitemap: every page search engines should keep, in the indexed
 * locale combination of each site language, with its language versions. Search and comparison pages are left
 * out, as their pages ask search engines to.
 */
export function sitemapXml(origin: string, ids: SitemapIds): string {
  const tails = [
    '',
    'about',
    'cards',
    'changelog',
    'members',
    'music',
    'privacy',
    'terms',
    ...ids.cards.map((id) => `cards/${encodeURIComponent(id)}`),
    ...ids.members.flatMap((id) =>
      ['', '/pictures', '/voices'].map(
        (page) => `members/${encodeURIComponent(id)}${page}`,
      ),
    ),
    ...ids.music.map((id) => `music/${encodeURIComponent(id)}`),
  ];
  const pages = tails.flatMap((tail) =>
    siteLocales.map((site) =>
      seoLinks(`/${site}/${gameLocaleForSite[site]}/${tail}`, origin)!,
    ),
  );
  const entries = pages.map(({ alternates, canonical }) =>
    [
      `<url><loc>${escapeXml(canonical)}</loc>`,
      ...alternates.map(
        ({ href, hreflang }) =>
          `<xhtml:link rel="alternate" hreflang="${hreflang}" href="${escapeXml(href)}"/>`,
      ),
      '</url>',
    ].join(''),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');
}
