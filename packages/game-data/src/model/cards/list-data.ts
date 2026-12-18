import type { CardImages } from '../assets.ts';
import type { CardSkillDescriptionData } from '../live-skill-description.ts';
import type { LiveLeaderSkillData, SkillDescription } from '../live-skills.ts';
import type { LocalizedNames, LocalizedText } from '../localized-text.ts';
import type { ConnectPosition } from '../skill-tree-connect-effects.ts';
import type {
  LiveActiveSkillLevelData,
  LivePassiveSkillLevelData,
  LiveSpecialSkillLevelData,
} from './skills.ts';

export type CardStatKey = 'performance' | 'technique' | 'sense';

export interface CardListItemData {
  /**
   * When the data build first saw the card (ISO 8601), or null for cards
   * already present when tracking began: master has no release date.
   */
  addedAt: string | null;
  assetId: string | null;
  attributeType: number;
  characterAssetId: string | null;
  characterId: string;
  characterName: LocalizedNames;
  characterOrder: number;
  costumeId: string | null;
  id: string;
  /** Paths of the card's images under the assets domain. */
  images: CardImages;
  level: number;
  liveActiveSkillId: string;
  livePassiveSkillId: string;
  liveSpecialSkillId: string;
  name: LocalizedNames;
  order: number;
  rarity: number;
  /** When the data build first found the card gone from master, else null. */
  removedAt: string | null;
  skillTreeConnectEffectId: string | null;
  specializations: CardStatKey[];
  stats: Record<CardStatKey, number>;
  total: number;
}

export interface CardListCostumeData {
  leaderSkillId: string | null;
  name: LocalizedText;
}

export interface CardListConnectEffectLevelData {
  description: LocalizedText;
  extentGroupId: string;
  level: number;
}

export interface CardListSkillData extends Omit<
  CardSkillDescriptionData,
  'effects' | 'activeEffects'
> {
  activeEffects: Readonly<
    Record<
      string,
      readonly {
        description: SkillDescription | null;
        type: number;
      }[]
    >
  >;
  activeSkills: Record<string, LiveActiveSkillLevelData[]>;
  effects: Readonly<
    Record<
      string,
      readonly {
        description: SkillDescription | null;
        type: number;
      }[]
    >
  >;
  leaderSkills: Record<string, LiveLeaderSkillData>;
  passiveSkills: Record<string, LivePassiveSkillLevelData[]>;
  specialSkills: Record<string, LiveSpecialSkillLevelData[]>;
}

export interface CardSkillTextLevel {
  level: number;
  text: LocalizedText;
}

/**
 * The composed skill texts of one card. A text keeps the game's
 * `[attribute=cute|pure|happy]…[/attribute]` markup (`tokenizeSkillText`
 * splits it) and is empty in a locale it could not be composed for.
 */
export interface CardSkillText {
  active: CardSkillTextLevel[];
  /** The leader skill of the card's costume, when it has one. */
  leader: LocalizedText | null;
  passive: CardSkillTextLevel[];
  special: CardSkillTextLevel[];
}

export interface CardListPayload {
  cards: CardListItemData[];
  connectEffects: Record<string, CardListConnectEffectLevelData[]>;
  connectExtents: Record<string, ConnectPosition[]>;
  costumes: Record<string, CardListCostumeData>;
  searchTextByCardId: Record<string, string>;
  skills: CardListSkillData;
  skillTexts: Record<string, CardSkillText>;
}
