import type {
  DescriptionCatalog,
  LivePassiveSkillEffectData,
  LiveSkillTargetData,
  LiveSkillTriggerData,
  PendingDescription,
  SkillDescription,
} from '../live-skills.ts';

export interface LivePassiveSkillLevelData {
  additionalLivePassiveSkillEffectGroupId: string | null;
  additionalLiveSkillTriggerGroupId: string | null;
  level: number;
  livePassiveSkillEffectGroupId: string;
  livePassiveSkillId: string;
  liveSkillTriggerGroupId: string | null;
}

export interface LiveActiveSkillLevelData {
  activationProbabilityPermilMultiply: number | null;
  additionalLiveActiveSkillEffectGroupId: string | null;
  additionalLiveSkillTriggerGroupId: string | null;
  coolTimeMillisecond: number | null;
  effectDurationMillisecond: number | null;
  level: number;
  limitCount: number | null;
  liveActiveSkillEffectGroupId: string;
  liveActiveSkillId: string;
  liveSkillTriggerGroupId: string | null;
}

export interface LiveSpecialSkillLevelData {
  additionalLiveActiveSkillEffectGroupId: string | null;
  additionalLiveSkillTriggerGroupId: string | null;
  effectDurationMillisecond: number | null;
  level: number;
  liveActiveSkillEffectGroupId: string;
  liveSpecialSkillId: string;
}

export interface LiveActiveSkillEffectData {
  description: SkillDescription | null;
  groupId: string;
  number: number;
  scoreUpBasedOnParameterPermilMultiply: number | null;
  type: number;
  value: string | null;
}

export interface CardSkillData {
  activeEffects: Record<string, LiveActiveSkillEffectData[]>;
  activeSkills: Record<string, LiveActiveSkillLevelData[]>;
  catalog: DescriptionCatalog;
  effects: Record<string, LivePassiveSkillEffectData[]>;
  passiveSkills: Record<string, LivePassiveSkillLevelData[]>;
  pendingDescriptions: PendingDescription[];
  specialSkills: Record<string, LiveSpecialSkillLevelData[]>;
  targets: LiveSkillTargetData[];
  triggers: Record<string, LiveSkillTriggerData[]>;
}
