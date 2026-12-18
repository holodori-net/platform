import type { CardData } from '../model/cards.ts';
import type { CardGrowthData } from '../model/cards/growth.ts';
import type { CardListItemData } from '../model/cards/list-data.ts';

import { calculateCardStats } from '../model/cards/stats.ts';
const allParameterUpPermilUpEffectType = 4;

export function calculateCardListStats(
  card: CardData,
  baseValue: number,
  growth: CardGrowthData,
): Pick<CardListItemData, 'stats' | 'total' | 'specializations'> {
  const potentialBonus = (growth.potentials[card.growth.potentialGroupId] ?? [])
    .filter((effect) => effect.effectType === allParameterUpPermilUpEffectType)
    .reduce((sum, effect) => sum + effect.value, 0);

  return calculateCardStats(
    card.growth.weightsPermil,
    baseValue,
    potentialBonus,
  );
}
