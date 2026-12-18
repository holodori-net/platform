import type { GameLocale } from '../language.ts';
import type { LiveSkillEffectTargetData } from './live-skill-effect-targets.ts';
import type { LocalizedText } from './localized-text.ts';

export type DescriptionDomain =
  'effect' | 'activeEffect' | 'trigger' | 'target';
export type DescriptionEntity =
  'target' | 'character' | 'group' | 'attribute' | 'judgement';
export type DescriptionParam =
  number | string | { id: string; kind: DescriptionEntity };
export interface SkillDescription {
  params: Record<string, DescriptionParam>;
  templateId: string;
}
export interface DescriptionTemplate {
  domain: DescriptionDomain;
  parameters: string[];
  text: LocalizedText;
  type: number;
}
export type ConfirmedDescriptionTemplates = Partial<
  Record<
    DescriptionDomain,
    Record<number, Pick<DescriptionTemplate, 'parameters' | 'text'>[]>
  >
>;
export interface DescriptionCatalog {
  labels: Record<
    Exclude<DescriptionEntity, 'target'>,
    Record<string, LocalizedText>
  > & { probability?: Record<string, LocalizedText> };
  templates: Record<string, DescriptionTemplate>;
}
export interface PendingDescription {
  key: string;
  language: GameLocale | null;
  reason: string;
  table: string;
  type: number | null;
}
export interface CostumeData {
  assetId: string;
  characterId: string;
  id: string;
  liveLeaderSkillId: string | null;
  name: LocalizedText;
}
export interface LiveLeaderSkillData {
  additionalLivePassiveSkillEffectGroupId: string | null;
  additionalLiveSkillTriggerGroupId: string | null;
  id: string;
  livePassiveSkillEffectGroupId: string;
  liveSkillTriggerGroupId: string | null;
}
export interface LivePassiveSkillEffectData {
  description: SkillDescription | null;
  groupId: string;
  liveSkillEffectTargetId: string | null;
  number: number;
  resourceIds: string[] | null;
  resourceType: number | null;
  type: number;
  value: string | null;
}
export interface LiveSkillTriggerData {
  cardAttributeType: number | null;
  characterGroupingId: string | null;
  characterIds: string[] | null;
  description: SkillDescription | null;
  groupId: string;
  liveNoteJudgementType: number | null;
  musicId: string | null;
  number: number;
  threshold: string | null;
  type: number;
}
export interface LiveSkillTargetData extends Omit<
  LiveSkillEffectTargetData,
  'description'
> {
  description: SkillDescription | null;
}
export interface LiveSkillData {
  catalog: DescriptionCatalog;
  costumes: CostumeData[];
  effects: Record<string, LivePassiveSkillEffectData[]>;
  leaderSkills: LiveLeaderSkillData[];
  pendingDescriptions: PendingDescription[];
  targets: LiveSkillTargetData[];
  triggers: Record<string, LiveSkillTriggerData[]>;
}
