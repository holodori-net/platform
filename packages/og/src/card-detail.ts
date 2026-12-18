import type { GameLocale } from '@holodori/game-data/language';
import type { CardDetailPayload } from '@holodori/game-data/model/cards/detail';

import { tokenizeSkillText } from '@holodori/game-data/model/skill-text';

/** `Projected` of `api-types.ts`: every localized text is one string. */
type Projected<T> =
  T extends Record<GameLocale, string>
    ? string
    : T extends readonly (infer Item)[]
      ? Projected<Item>[]
      : T extends object
        ? { [K in keyof T]: Projected<T[K]> }
        : T;

/** What the page keeps of `GET /cards/{id}` for one game locale. */
export type CardDetail = Projected<Omit<CardDetailPayload, 'skills'>> & {
  masterVersion: string;
};

type SkillLevelRow = { level: number };
/** The parts of the card's skill tables that say what each level does. */
export type SkillTables = {
  activeEffects: Record<string, readonly { type: number }[]>;
  activeSkills: Record<
    string,
    readonly (SkillLevelRow & { liveActiveSkillEffectGroupId: string })[]
  >;
  effects: Record<string, readonly { type: number }[]>;
  passiveSkills: Record<
    string,
    readonly (SkillLevelRow & { livePassiveSkillEffectGroupId: string })[]
  >;
  specialSkills: Record<
    string,
    readonly (SkillLevelRow & { liveActiveSkillEffectGroupId: string })[]
  >;
};
/** The main effect type of each skill, by skill level. */
export type SkillEffectTypes = Record<
  'active' | 'passive' | 'special',
  Record<number, number>
>;

/**
 * The first effect type of every level of a card's three skills. The game
 * draws a skill's icon from it.
 */
export function skillEffectTypes(
  card: {
    liveActiveSkillId: string;
    livePassiveSkillId: string;
    liveSpecialSkillId: string;
  },
  skills: SkillTables,
): SkillEffectTypes {
  const byLevel = <Row extends SkillLevelRow>(
    rows: readonly Row[] | undefined,
    type: (row: Row) => number | undefined,
  ) => {
    const types: Record<number, number> = {};
    for (const row of rows ?? []) {
      const found = type(row);
      if (found !== undefined) types[row.level] = found;
    }
    return types;
  };
  return {
    active: byLevel(
      skills.activeSkills[card.liveActiveSkillId],
      (row) =>
        skills.activeEffects[row.liveActiveSkillEffectGroupId]?.[0]?.type,
    ),
    passive: byLevel(
      skills.passiveSkills[card.livePassiveSkillId],
      (row) => skills.effects[row.livePassiveSkillEffectGroupId]?.[0]?.type,
    ),
    special: byLevel(
      skills.specialSkills[card.liveSpecialSkillId],
      (row) =>
        skills.activeEffects[row.liveActiveSkillEffectGroupId]?.[0]?.type,
    ),
  };
}

export type Potential = CardDetail['growth']['potentials'][number];
export type SkillKind = 'active' | 'connect' | 'passive' | 'special';

/** The potential effect types that raise a skill's level. */
const skillOfEffect: Readonly<Record<number, SkillKind>> = {
  1: 'active',
  2: 'passive',
  3: 'special',
  5: 'connect',
};
/** The potential effect type that raises every stat, in permil. */
const STATS_EFFECT = 4;

export type BloomEffect =
  | { kind: 'skill'; level: number; skill: SkillKind }
  | { kind: 'stats'; percent: number };

/** What each bloom stage adds, in stage order. */
export function bloomStages(potentials: readonly Potential[]) {
  const stages = new Map<number, BloomEffect[]>();
  for (const row of [...potentials].sort(
    (a, b) => a.upgradeCount - b.upgradeCount,
  )) {
    const skill = skillOfEffect[row.effectType];
    const effect: BloomEffect | null = skill
      ? { kind: 'skill', level: row.value, skill }
      : row.effectType === STATS_EFFECT
        ? { kind: 'stats', percent: row.value / 10 }
        : null;
    if (!effect) continue;
    stages.set(row.upgradeCount, [
      ...(stages.get(row.upgradeCount) ?? []),
      effect,
    ]);
  }
  return [...stages].map(([stage, effects]) => ({ effects, stage }));
}

/** The bloom stage from which `skill` is at `level` or higher; 0 is from the start. */
export function skillUnlockStage(
  potentials: readonly Potential[],
  skill: SkillKind,
  level: number,
): null | number {
  if (level <= 1) return 0;
  const stages = potentials
    .filter(
      (row) => skillOfEffect[row.effectType] === skill && row.value >= level,
    )
    .map((row) => row.upgradeCount);
  return stages.length ? Math.min(...stages) : null;
}

export interface SkillTextSegment {
  attribute?: 'cute' | 'happy' | 'pure';
  /** A value that is higher than at the level before. */
  raised?: boolean;
  text: string;
}

const numberPattern = /\d+(?:\.\d+)?/g;
const highlightPattern = /\[highlight\](.*?)\[\/highlight\]/g;
const plain = (text: string) =>
  tokenizeSkillText(text.replaceAll(/\[\/?highlight\]/g, ''))
    .map((part) => part.value)
    .join('');

/**
 * Splits a skill text into plain runs, attribute names and raised values.
 * Raised values are the game's own `[highlight]` marks, or, given the text
 * of the level before, the numbers that differ from it.
 */
export function skillTextSegments(
  text: string,
  previous?: string,
): SkillTextSegment[] {
  const segments: SkillTextSegment[] = [];
  const push = (value: string, raised = false) => {
    if (value)
      segments.push(raised ? { raised, text: value } : { text: value });
  };
  const before = previous === undefined ? null : plain(previous);
  const oldNumbers = before?.match(numberPattern) ?? [];
  const compare =
    before !== null &&
    oldNumbers.length === (plain(text).match(numberPattern) ?? []).length;
  let index = 0;
  const numbers = (value: string) => {
    let cursor = 0;
    for (const match of value.matchAll(numberPattern)) {
      push(value.slice(cursor, match.index));
      push(match[0], compare && oldNumbers[index] !== match[0]);
      index += 1;
      cursor = match.index + match[0].length;
    }
    push(value.slice(cursor));
  };
  for (const part of tokenizeSkillText(text)) {
    if (part.type === 'attribute') {
      segments.push({ attribute: part.attribute, text: part.value });
      continue;
    }
    let cursor = 0;
    for (const match of part.value.matchAll(highlightPattern)) {
      numbers(part.value.slice(cursor, match.index));
      push(match[1] ?? '', true);
      index += (match[1]?.match(numberPattern) ?? []).length;
      cursor = match.index + match[0].length;
    }
    numbers(part.value.slice(cursor));
  }
  return segments;
}
