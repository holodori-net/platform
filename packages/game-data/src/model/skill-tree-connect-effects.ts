import type { LocalizedText } from './localized-text.ts';

export interface ConnectPosition {
  x: number;
  y: number;
}

export interface SkillTreeConnectEffectData {
  additionalSkillTreeEffectId: string | null;
  connectEffectType: number;
  description: LocalizedText;
  effectPermilUp: string | null;
  id: string;
  level: number;
  skillTreeConnectEffectExtentGroupId: string;
  targetNodeGrade: number | null;
  targetNodeType: number | null;
  targetSkillTreeEffectId: string | null;
}

export interface SkillTreeConnectData {
  effects: Record<string, SkillTreeConnectEffectData[]>;
  extents: Record<string, ConnectPosition[]>;
}
