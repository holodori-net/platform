import type {
  CardItem,
  CardSectionsResponse,
  CardTileSkills,
} from './api-types';

/** The skill sections of `card` from a card list response. */
export function tileSkills(
  data: Omit<CardSectionsResponse, 'cards' | 'assetRevision' | 'masterVersion'>,
  card: CardItem,
): CardTileSkills {
  const effect = card.skillTreeConnectEffectId
    ? data.connectEffects[card.skillTreeConnectEffectId]
    : undefined;
  return {
    connect: effect?.length
      ? {
          levels: effect.map((row) => ({
            level: row.level,
            text: row.description,
          })),
          positions: data.connectExtents[effect[0]!.extentGroupId] ?? [],
        }
      : null,
    costumeName: card.costumeId
      ? (data.costumes[card.costumeId]?.name ?? null)
      : null,
    text: data.skillTexts[card.id],
  };
}
