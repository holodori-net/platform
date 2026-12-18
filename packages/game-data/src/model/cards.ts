import type { LocalizedNames } from './localized-text.ts';

export interface CardGrowth {
  levelGroupId: string;
  levelLimitGroupId: string;
  potentialGroupId: string;
  weightsPermil: {
    performance: number;
    sense: number;
    technique: number;
  };
}

export interface CardData {
  assetId: string | null;
  assetType: number;
  attributeType: number;
  characterId: string;
  growth: CardGrowth;
  horizontalAnchorType: number;
  id: string;
  liveActiveSkillId: string;
  livePassiveSkillId: string;
  liveSpecialSkillId: string;
  name: LocalizedNames;
  order: number;
  rarity: number;
  rewardCostumeId: string | null;
  skillTreeConnectEffectId: string | null;
  verticalAnchorType: number;
}
