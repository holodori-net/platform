import { stableJson } from '@holodori/core';

import type { CardListItemData, CardListPayload } from './list-data.ts';

/** The card list of an earlier build, which the new one is compared with. */
export interface CardHistoryBaseline {
  /** When the baseline was built. */
  builtAt: string;
  list: CardListPayload;
  masterVersion: string;
}

export interface CardHistoryResult {
  /** Ids of the removed cards carried over from the baseline. */
  carried: string[];
  list: CardListPayload;
}

/**
 * Sets `addedAt` and `removedAt` on a card list read from master by comparing
 * it with the list of an earlier build, and carries over the cards that are
 * no longer in master.
 *
 * A baseline of the same master version (a rebuild) only passes its dates on.
 * Against another version, a card the baseline lacks was added at `builtAt`
 * and a card only the baseline has was removed at `builtAt`. A removed card
 * keeps its summary, costume, connect effect, search text and skill texts; its
 * raw skill rows are not carried over, since they refer to rows of an older
 * master.
 */
export function applyCardHistory(
  list: CardListPayload,
  baseline: CardHistoryBaseline | undefined,
  build: { builtAt: string; masterVersion: string },
): CardHistoryResult {
  if (!baseline) return { carried: [], list };
  const sameVersion = baseline.masterVersion === build.masterVersion;
  const previous = new Map(baseline.list.cards.map((card) => [card.id, card]));
  const current = new Set(list.cards.map((card) => card.id));

  const cards = list.cards.map((card): CardListItemData => {
    const before = previous.get(card.id);
    return {
      ...card,
      addedAt: before ? before.addedAt : sameVersion ? null : build.builtAt,
      // A card that comes back is in the game again.
      removedAt: null,
    };
  });
  const result: CardListPayload = {
    ...list,
    cards,
    connectEffects: { ...list.connectEffects },
    connectExtents: { ...list.connectExtents },
    costumes: { ...list.costumes },
    searchTextByCardId: { ...list.searchTextByCardId },
    skillTexts: { ...list.skillTexts },
  };

  const carried: string[] = [];
  for (const card of baseline.list.cards) {
    if (current.has(card.id)) continue;
    carried.push(card.id);
    cards.push({ ...card, removedAt: card.removedAt ?? build.builtAt });
    const { connectEffects, connectExtents, costumes } = baseline.list;
    const costume = costumes[card.costumeId ?? ''];
    if (costume && card.costumeId) result.costumes[card.costumeId] ??= costume;
    const effectId = card.skillTreeConnectEffectId;
    const levels = effectId ? connectEffects[effectId] : undefined;
    if (effectId && levels) {
      result.connectEffects[effectId] ??= levels;
      for (const { extentGroupId } of levels) {
        const extent = connectExtents[extentGroupId];
        if (extent) result.connectExtents[extentGroupId] ??= extent;
      }
    }
    const searchText = baseline.list.searchTextByCardId[card.id];
    if (searchText !== undefined)
      result.searchTextByCardId[card.id] = searchText;
    const skillText = baseline.list.skillTexts[card.id];
    if (skillText) result.skillTexts[card.id] = skillText;
  }
  return { carried, list: result };
}

/**
 * The cards a list added, changed and removed against the list of the
 * version before it, by id in list order. A card is changed when its list
 * entry (dates and image paths aside) or its skill texts differ; a card that was already
 * removed in the earlier list is in neither group. The order of object keys
 * does not count: the earlier list usually comes from a stored file, whose
 * keys are sorted.
 */
export function cardChanges(
  list: CardListPayload,
  previous: CardListPayload,
): { added: string[]; changed: string[]; removed: string[] } {
  const comparable = (source: CardListPayload, card: CardListItemData) =>
    stableJson([
      { ...card, addedAt: null, images: null, removedAt: null },
      source.skillTexts[card.id] ?? null,
    ]);
  const before = new Map(previous.cards.map((card) => [card.id, card]));
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const card of list.cards) {
    const earlier = before.get(card.id);
    if (card.removedAt !== null) {
      if (earlier && earlier.removedAt === null) removed.push(card.id);
    } else if (!earlier || earlier.removedAt !== null) added.push(card.id);
    else if (comparable(list, card) !== comparable(previous, earlier))
      changed.push(card.id);
  }
  return { added, changed, removed };
}
