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
