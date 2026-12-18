import type { LocalizedText } from './localized-text.ts';

export interface LiveSkillEffectTargetData {
  cardAttributeType: number | null;
  characterGroupingId: string | null;
  characterId: string | null;
  description: LocalizedText;
  id: string;
  targetCount: number | null;
  type: number;
}
