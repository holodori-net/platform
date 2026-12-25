import type { GameLocale, SiteLocale } from '@holodori/game-data/language';

import type { OgMode } from './palette.ts';

/**
 * The link preview images (P1SharePreview), drawn by the rendering service
 * (`apps/render`). Every image is 1200×630 JPEG; `v`
 * names the data or app version, so a new version gets a new address and
 * the old one can be cached for long.
 */
export const shareImageSize = { height: 630, width: 1200 } as const;

export type ShareImage =
  | {
      game: GameLocale;
      id: string;
      kind: 'card';
      /** A level and bloom stage to draw the card at; fully grown when none. */
      pick?: { bloom: number; level: number };
      site: SiteLocale;
      /**
       * The visitor's theme, for the download (P1OgDetailThemes): a member
       * (null for the site's own theme) and the colour mode. Without it the
       * card wears its member's light theme (P1OgDetail 3).
       */
      theme?: OgTheme;
    }
  | { game: GameLocale; id: string; kind: 'member'; site: SiteLocale }
  | {
      game: GameLocale;
      /** The first cards, which the image shows. */
      ids: string[];
      kind: 'compare';
      site: SiteLocale;
      /** How many cards the comparison has in all. */
      total: number;
    }
  | { game: GameLocale; kind: 'cards'; site: SiteLocale }
  | { game: GameLocale; kind: 'members'; site: SiteLocale }
  | {
      game: GameLocale;
      kind: 'music';
      /**
       * The newest released song: songs open at set times between data
       * updates, so the address changes when the list does.
       */
      latest: string;
      site: SiteLocale;
    }
  | {
      game: GameLocale;
      /** One song (P2OgMusicDetail). */
      id: string;
      kind: 'song';
      site: SiteLocale;
    }
  | { kind: 'site'; site: SiteLocale };

/** A theme to draw an image in: a member's (null: the site's own) and a mode. */
export interface OgTheme {
  member: null | string;
  mode: OgMode;
}

/** A member id as the API names one, the only theme a query may ask for. */
export const ogThemeMember = /^chr-\d{5}$/;

/** The compare image shows this many cards (the last as "+N" when more). */
export const shareCompareShown = 4;

/**
 * The image's path on the site, without the version. A card picked at a
 * level and bloom stage (the download of the share menu) carries them in
 * the query, always in the same order, so one image has one address; it is
 * drawn at twice the size (2400×1260).
 */
export function shareImagePath(image: ShareImage): string {
  if (image.kind === 'card' && image.pick) {
    const theme = image.theme
      ? `&mode=${image.theme.mode}${image.theme.member ? `&theme=${image.theme.member}` : ''}`
      : '';
    return `/og/${image.site}/${image.game}/card/${encodeURIComponent(image.id)}.jpg?lv=${image.pick.level}&bloom=${image.pick.bloom}${theme}`;
  }
  switch (image.kind) {
    case 'card':
    case 'member':
    case 'song':
      return `/og/${image.site}/${image.game}/${image.kind}/${encodeURIComponent(image.id)}.jpg`;
    case 'compare':
      return `/og/${image.site}/${image.game}/compare/${image.total}/${image.ids
        .slice(0, shareCompareShown)
        .map(encodeURIComponent)
        .join(',')}.jpg`;
    case 'cards':
    case 'members':
      return `/og/${image.site}/${image.game}/${image.kind}.jpg`;
    case 'music':
      return `/og/${image.site}/${image.game}/music/${encodeURIComponent(image.latest)}.jpg`;
    case 'site':
      return `/og/${image.site}/site.jpg`;
  }
}

/**
 * Whether an image is drawn for a visitor's own choice (a comparison, a
 * download) rather than fixed by the data. Such images are never stored:
 * the CDN keeps them under their address.
 */
export const isDrawnOnRequest = (image: ShareImage): boolean =>
  image.kind === 'compare' || (image.kind === 'card' && !!image.pick);

export interface ShareImageVersions {
  /** The commit the website and the rendering service are built from. */
  app: string;
  /** The masterVersion of the data; undefined while it is unknown. */
  data: string | undefined;
}

/**
 * What an image's address is versioned by: site images change with the app,
 * the others with the data and the app (a new layout must not be hidden
 * behind a cached image). Null while the data's version is unknown.
 */
export function shareImageVersion(
  image: ShareImage,
  versions: ShareImageVersions,
): null | string {
  const app = versions.app.slice(0, 7);
  if (image.kind === 'site') return app;
  return versions.data ? `${versions.data.slice(0, 12)}.${app}` : null;
}

/** The image's path with its version (`v`), which it can be cached under. */
export function shareImageAddress(
  image: ShareImage,
  versions: ShareImageVersions,
): string {
  const path = shareImagePath(image);
  const version = shareImageVersion(image, versions);
  if (version === null) return path;
  return `${path}${path.includes('?') ? '&' : '?'}v=${version}`;
}

/** Reads a path made by `shareImagePath`; null for anything else. */
export function parseShareImagePath(
  path: string,
  isSite: (value: string) => value is SiteLocale,
  isGame: (value: string) => value is GameLocale,
): null | ShareImage {
  const parts = path.replace(/^\/+/, '').split('/');
  if (parts[0] === 'og') parts.shift();
  const [site, second, kind, ...rest] = parts;
  if (!site || !isSite(site) || !second) return null;
  if (second === 'site.jpg' && kind === undefined)
    return { kind: 'site', site };
  if ((kind === 'cards.jpg' || kind === 'members.jpg') && rest.length === 0)
    return isGame(second)
      ? { game: second, kind: kind === 'cards.jpg' ? 'cards' : 'members', site }
      : null;
  const total = kind === 'compare' ? Number(rest.shift()) : null;
  const file = rest[0];
  if (!isGame(second) || !file?.endsWith('.jpg') || rest.length !== 1)
    return null;
  let name: string;
  try {
    name = decodeURIComponent(file.slice(0, -'.jpg'.length));
  } catch {
    return null;
  }
  if (!name) return null;
  if (kind === 'card') return { game: second, id: name, kind, site };
  if (kind === 'member') return { game: second, id: name, kind, site };
  if (kind === 'song' && /^m\d+$/.test(name))
    return { game: second, id: name, kind, site };
  if (kind === 'music' && /^m\d+$/.test(name))
    return { game: second, kind, latest: name, site };
  if (kind === 'compare' && total !== null && Number.isSafeInteger(total)) {
    const ids = name.split(',').filter(Boolean);
    if (ids.length === 0 || ids.length > shareCompareShown) return null;
    if (total < ids.length || total > 1000) return null;
    return { game: second, ids, kind, site, total };
  }
  return null;
}
