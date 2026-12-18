import type { CardDetailGrowthData } from '@holodori/game-data/model/cards/detail';

import {
  calculateCardGrowth,
  getMaxCardGrowth,
  selectCardGrowthLevel,
} from '@holodori/game-data/model/cards/stats';

import type { SkillLevelText } from './api-types';

/** The card ids of a compare link (`ids=a,b,c`), in order, without repeats. */
export function parseCompareIds(raw: unknown): string[] {
  const value = Array.isArray(raw) ? raw.join(',') : raw;
  if (typeof value !== 'string') return [];
  return [
    ...new Set(
      value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ];
}

/** One card's value in a number row of the comparison. */
export interface StatCell {
  /** How far below the highest value of the row; 0 for the highest. */
  gap: number;
  /** The value as a percentage of the highest, for the bar. */
  share: number;
  top: boolean;
  value: number;
}

/** A number row: every value against the highest of the compared cards. */
export function statCells(values: readonly number[]): StatCell[] {
  const highest = Math.max(...values);
  return values.map((value) => ({
    gap: highest - value,
    share: highest > 0 ? Math.round((value / highest) * 100) : 0,
    top: value === highest,
    value,
  }));
}

/**
 * The text of a skill at `level` with the level before it (to mark what
 * rose), or at its highest level when it does not reach `level`. `level` is
 * the level the text is for.
 */
export function levelText(
  levels: readonly SkillLevelText[] | undefined,
  level: number,
): null | { level: number; previous?: string; text: string } {
  if (!levels?.length) return null;
  const found = levels.findIndex((row) => row.level === level);
  const index = found === -1 ? levels.length - 1 : found;
  return {
    level: levels[index]!.level,
    previous: levels[index - 1]?.text,
    text: levels[index]!.text,
  };
}

/**
 * The per-card numbers of a compare link (`lv=80,60,80`), one per card in
 * the order of `ids`; null where the link leaves it out or it is not a
 * whole number.
 */
export function parseCompareNumbers(
  raw: unknown,
  count: number,
): (null | number)[] {
  const value = Array.isArray(raw) ? raw.join(',') : raw;
  const parts = typeof value === 'string' ? value.split(',') : [];
  return Array.from({ length: count }, (_, index) => {
    const part = parts[index]?.trim() ?? '';
    return /^\d+$/.test(part) ? Number(part) : null;
  });
}

/** The highest bloom stage the compare page offers. */
export const MAX_BLOOM = 5;

/** A card's level and bloom stage on the compare page. */
export interface CompareGrowth {
  bloom: number;
  level: number;
}

/** The highest level of a card: its default on the compare page. */
export const maxLevel = (growth: CardDetailGrowthData) =>
  getMaxCardGrowth(growth).level;

/**
 * A card's chosen level and bloom stage, kept within what the card has: the
 * level between 1 and its cap, the stage between 0 and 5; the highest level
 * and stage 5 when not chosen.
 */
export function clampGrowth(
  growth: CardDetailGrowthData,
  chosen: { bloom: null | number; level: null | number },
): CompareGrowth {
  const top = maxLevel(growth);
  const clamp = (value: number, high: number) =>
    Math.min(high, Math.max(0, Math.floor(value)));
  return {
    bloom: chosen.bloom === null ? MAX_BLOOM : clamp(chosen.bloom, MAX_BLOOM),
    level: chosen.level === null ? top : Math.max(1, clamp(chosen.level, top)),
  };
}

/**
 * The stats and skill levels of a card at a level and bloom stage, worked
 * out as on the card page.
 */
export function compareStats(
  growth: CardDetailGrowthData,
  { bloom, level }: CompareGrowth,
) {
  return calculateCardGrowth(
    growth,
    selectCardGrowthLevel(growth, { level, potentialUpgradeCount: bloom }),
  );
}

/** Whether the cards of a row do not all show the same thing. */
export function differs(values: readonly unknown[]): boolean {
  return new Set(values.map((value) => JSON.stringify(value ?? null))).size > 1;
}
