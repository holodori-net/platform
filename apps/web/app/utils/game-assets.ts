/** Game icons used by tiles and filters (served with the site for now). */
export const gameIcons = {
  attribute: (type: number) =>
    ({
      1: '/game/attr_cute.webp',
      2: '/game/attr_pure.webp',
      3: '/game/attr_happy.webp',
    })[type] ?? null,
  /** The clock of the length pill (`ui_999_ico_clock_l`). */
  clock: '/game/ico_clock.webp',
  /** The disc of the song category pill (`ui_999_ico_disc_l`). */
  disc: '/game/ico_disc.webp',
  rarityStar: '/game/rare_star.webp',
  /** The first frame of `rarityStar`, which never moves. */
  rarityStarStill: '/game/rare_star_still.webp',
  stat: (stat: 'performance' | 'sense' | 'technique') =>
    `/game/stat_${stat}.webp`,
};

/**
 * Gives the URL of a stored asset from its path in an API payload (`images`).
 * Null for a missing path: the asset was not exported, so a caller leaves
 * it out or draws its placeholder.
 */
export function useAssetUrl() {
  const base = useRuntimeConfig().public.assetsBase.replace(/\/+$/, '');
  return (path: null | string | undefined) => (path ? `${base}/${path}` : null);
}

/**
 * The URL of an asset drawn as a CSS mask. A mask is fetched with CORS, and
 * the asset host allows that only in answers to CORS requests, so a copy that
 * a plain `<img>` left in the browser's cache fails the mask. Masks get an
 * address of their own; an `<img>` of one needs `crossorigin="anonymous"`.
 * @param url - What `useAssetUrl` gave.
 */
export const maskUrl = <T extends null | string | undefined>(url: T) =>
  (url ? `${url}?mask` : url) as T;
