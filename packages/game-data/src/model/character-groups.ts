import type { LocalizedText } from './localized-text.ts';

export interface CharacterGroupData {
  assetId: string;
  characterIds: string[];
  color1: string;
  color2: string;
  description: LocalizedText;
  id: string;
  isRegular: boolean;
  name: LocalizedText;
  order: number;
}
