import type { LocalizedText } from './localized-text.ts';

/** One gacha, as the archive of the game's gacha list records it. */
export interface GachaData {
  /**
   * Every card the gacha can give. Null for a gacha whose pool the game does
   * not publish (a selection gacha, where the player picks the candidates).
   */
  cardIds: null | string[];
  /** When it closes; null for a permanent gacha. */
  endAt: null | string;
  id: string;
  name: LocalizedText;
  /** The cards with a raised rate, which the gacha is held for. */
  pickupCardIds: string[];
  /** When it opens; null for a permanent gacha. */
  startAt: null | string;
}

/** `data/{mv}/gachas.json`, as `GET /gachas` returns it. */
export interface GachasPayload {
  /** Newest first; permanent gachas last. */
  gachas: GachaData[];
}

/** A gacha a card can be obtained from. */
export interface CardObtainGacha {
  endAt: null | string;
  id: string;
  name: LocalizedText;
  /** Whether the card has a raised rate in this gacha. */
  pickup: boolean;
  startAt: null | string;
}

/**
 * How to obtain a card, as far as the gacha archive tells: the gachas that
 * feature it (`pickup`) and the permanent gachas whose pool has it. Limited
 * gachas that merely include the card in their pool are left out: nearly
 * every limited pool holds nearly every earlier card.
 */
export interface CardObtain {
  gachas: CardObtainGacha[];
}

/** Newest first by opening time, permanent gachas last, then by id. */
export function sortGachas(gachas: readonly GachaData[]): GachaData[] {
  return [...gachas].sort(
    (a, b) =>
      (b.startAt ?? '').localeCompare(a.startAt ?? '') ||
      a.id.localeCompare(b.id),
  );
}

/** `CardObtain` of one card; `gachas` in the order `sortGachas` gives. */
export function cardObtain(
  gachas: readonly GachaData[],
  cardId: string,
): CardObtain {
  return {
    gachas: gachas.flatMap((gacha): CardObtainGacha[] => {
      const pickup = gacha.pickupCardIds.includes(cardId);
      const permanent =
        gacha.startAt === null && (gacha.cardIds?.includes(cardId) ?? false);
      if (!pickup && !permanent) return [];
      const { endAt, id, name, startAt } = gacha;
      return [{ endAt, id, name, pickup, startAt }];
    }),
  };
}
