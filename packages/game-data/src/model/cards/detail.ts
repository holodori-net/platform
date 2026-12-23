import type {
  CardArtwork,
  CardMedia,
  CostumeImages,
  MemberImages,
  SkillEffectIcons,
} from '../assets.ts';
import type { CardData } from '../cards.ts';
import type { CharacterGroupData } from '../character-groups.ts';
import type { CardObtain } from '../gachas.ts';
import type { CardVoiceLine } from '../voices.ts';
import type {
  CardListCostumeData,
  CardListItemData,
  CardListPayload,
  CardSkillText,
} from './list-data.ts';

export interface CardDetailCostumeData extends CardListCostumeData {
  assetId: string;
  images: CostumeImages;
}

export interface CardDetailGrowthData {
  levelLimits: { levelLimit: number; limitBreakCount: number }[];
  levels: { level: number; parameterBaseValue: number }[];
  potentials: { effectType: number; upgradeCount: number; value: number }[];
  weightsPermil: Record<'performance' | 'technique' | 'sense', number>;
}

export interface CardDetailPayload extends Omit<
  CardListPayload,
  'cards' | 'costumes' | 'searchTextByCardId' | 'skillTexts'
> {
  /** The artwork every card page is drawn with; the same in every card of a data version. */
  artwork: CardArtwork;
  card: CardListItemData & Pick<CardData, 'assetType'>;
  characterGroups: Array<
    Pick<CharacterGroupData, 'id' | 'name' | 'color1' | 'color2'>
  >;
  /** The images of the card's member, for the page's decorations. */
  characterImages: MemberImages;
  costumes: Record<string, CardDetailCostumeData>;
  growth: CardDetailGrowthData;
  /**
   * The last data version that had the card in master, for a removed card
   * (whose data stays as it was then); null while the card is in the game.
   */
  lastSeen: { builtAt: string; masterVersion: string } | null;
  /** The card's movies and voice line. */
  media: CardMedia;
  /** Null when the data version was built without the gacha archive. */
  obtain: CardObtain | null;
  /** The icons of the skill effect types, for the skill sections. */
  skillIcons: SkillEffectIcons;
  skillText: CardSkillText;
  voiceAssetId: string | null;
  /** What the member says on the card; empty for a card without voices. */
  voices: CardVoiceLine[];
}

export interface CardDetailIndex {
  cardIds: string[];
}
export interface CardGrowthSelection {
  level: number;
  limitBreakCount: number;
  potentialUpgradeCount: number;
}
