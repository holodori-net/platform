import type { MemberImages } from './assets.ts';
import type { LocalizedNames, LocalizedText } from './localized-text.ts';

export interface CharacterData {
  /**
   * Other names the game itself gives the member, in every game locale: short
   * names, the English names and the search keywords (readings such as
   * `ときの そら`). None equals one of the full names in `name`.
   */
  aliases: string[];
  assetId: string | null;
  bgmAssetId: string | null;
  birthday: { day: number; month: number };
  color1: string | null;
  color2: string | null;
  color3: string | null;
  color4: string | null;
  color5: string | null;
  comment: LocalizedText | null;
  debutDate: { day: number; month: number; year: number };
  defaultCostumeId: string;
  defaultSdCostumeId: string;
  description: LocalizedText | null;
  dominantHandType: number;
  fanName: LocalizedText | null;
  growth: {
    levelGroupId: string | null;
    skillTreeNodePositionGroupId: string | null;
    skillTreePointId: string | null;
  };
  id: string;
  isPlayable: boolean;
  isTutorial: boolean | null;
  name: LocalizedNames;
  order: number;
  personalityType: number | null;
  productionId: string | null;
  regularGroupIds: string[];
  regularGroupName: LocalizedText | null;
  sdPersonalityType: number | null;
  shortName: LocalizedText;
  xUrl: string | null;
  youtubeUrl: string | null;
}

export type CharacterListItemData = Pick<
  CharacterData,
  | 'aliases'
  | 'assetId'
  | 'color1'
  | 'id'
  | 'isPlayable'
  | 'name'
  | 'order'
  | 'productionId'
  | 'shortName'
> & {
  /** Paths of the member's images under the assets domain. */
  images: MemberImages;
};

/**
 * The aliases of a member, from the names master holds besides the full
 * name: in locale order, short names first, then the English names, then the
 * search keywords, without repeats and without the full names.
 */
export function characterAliases(source: {
  name: LocalizedText;
  nameEng: null | string;
  /** The search keyword texts, in locale order. */
  searchKeywords: readonly string[];
  shortName: LocalizedText;
  shortNameEng: null | string;
}): string[] {
  const names = new Set(Object.values(source.name).map((text) => text.trim()));
  const aliases = new Set<string>();
  for (const candidate of [
    ...Object.values(source.shortName),
    source.shortNameEng,
    source.nameEng,
    ...source.searchKeywords,
  ]) {
    const text = candidate?.trim();
    if (text && !names.has(text)) aliases.add(text);
  }
  return [...aliases];
}
