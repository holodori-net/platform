/** A gacha a card comes from, as `obtain.gachas` lists it. */
export interface ObtainGacha {
  endAt: null | string;
  id: string;
  name: string;
  pickup: boolean;
  startAt: null | string;
}

export interface ObtainRow {
  endAt: null | string;
  id: string;
  name: string;
  pickup: boolean;
  startAt: null | string;
  /** `ended` once the end has passed; `permanent` with no period at all. */
  state: 'ended' | 'open' | 'permanent';
}

/**
 * The gachas of a card as the page lists them, in the API's order.
 * @param gachas - `obtain.gachas`.
 * @param now - The current time, in milliseconds.
 * @returns One row per gacha.
 */
export function obtainRows(
  gachas: readonly ObtainGacha[],
  now: number,
): ObtainRow[] {
  return gachas.map((gacha) => ({
    endAt: gacha.endAt,
    id: gacha.id,
    // Names carry the line breaks of the game's banners.
    name: gacha.name.replace(/\s*\n\s*/g, ' ').trim(),
    pickup: gacha.pickup,
    startAt: gacha.startAt,
    state:
      gacha.startAt === null && gacha.endAt === null
        ? 'permanent'
        : gacha.endAt !== null && Date.parse(gacha.endAt) < now
          ? 'ended'
          : 'open',
  }));
}
