import type { MusicEfficiency } from '@holodori/game-data/model/music';
import type { MusicItem } from '@holodori/og/music';

import { type Difficulty, formatInteger } from '@holodori/og/music';

export {
  difficulties,
  type Difficulty,
  formatBpm,
  formatInteger,
  formatLength,
  isReleased,
  type MusicItem,
  newestMusic,
} from '@holodori/og/music';

/** The in-game difficulty colours (tokens `--diff-*`). */
export const difficultyColor = (difficulty: Difficulty) =>
  `var(--diff-${difficulty})`;
/**
 * A difficulty's level chip (P2Music): the tint of its colour, a 1px line in
 * the colour and readable text (tokens `--diff-*-tint`, `-line`, `-ink` in
 * site.css). Chips carry no text shadow.
 */
export const difficultyChip = (difficulty: Difficulty) => ({
  background: `var(--diff-${difficulty}-tint)`,
  boxShadow: `inset 0 0 0 1px var(--diff-${difficulty}-line)`,
  color: `var(--diff-${difficulty}-ink)`,
});
/** "EXPERT": the game writes difficulty names in capitals in every language. */
export const difficultyName = (difficulty: Difficulty) =>
  difficulty.toUpperCase();

/** "0:58" for a time in milliseconds, rounded down to the second. */
export function formatClock(ms: number): string {
  const whole = Math.floor(ms / 1000);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** "60.3%" from a share 0–1. */
export const formatPercent = (share: number) => `${(share * 100).toFixed(1)}%`;

/** "×1.114". */
export const formatMultiplier = (value: number) => `×${value.toFixed(3)}`;

/** "7.7". */
export const formatNps = (value: number) => value.toFixed(1);

/**
 * A score in units of ten thousand ("42.0萬", "42.0万") for narrow screens;
 * English keeps "420K".
 */
export function formatScoreShort(score: number, locale: string): string {
  if (locale === 'en') return `${(score / 1000).toFixed(0)}K`;
  return `${(score / 10_000).toFixed(1)}${locale === 'ja' ? '万' : '萬'}`;
}

/** NEW: opened within the last seven days. */
export function isNew(song: MusicItem, now: number): boolean {
  if (song.atLaunch || !song.releasedAt) return false;
  const at = Date.parse(song.releasedAt);
  return at <= now && now - at < 7 * 24 * 60 * 60 * 1000;
}

/** The weight of each class `[t, f, r]` (see `charts/scoring.ts`). */
export const classWeights = [1, 1.05, 0.1] as const;
/** Weighted count of class counts `[t, f, r]`. */
export const weighted = (counts: readonly number[]) =>
  classWeights.reduce((sum, weight, i) => sum + (counts[i] ?? 0) * weight, 0);

/**
 * The song's coefficient in permil, read back from the song coefficient
 * (`1 + permil / 1000 × (level − 5)`); null at level 5, where it cancels out.
 */
export function songPermil(
  efficiency: Pick<MusicEfficiency, 'songCoefficient'>,
  level: number,
) {
  return level === 5
    ? null
    : Math.round(((efficiency.songCoefficient - 1) * 1000) / (level - 5));
}

/** Efficiency figures the list shows and sorts by. */
export const efficiencyKeys = [
  'score',
  'skillShare',
  'feverShare',
  'multiplier',
] as const;
export type EfficiencyKey = (typeof efficiencyKeys)[number];

/** The value of an efficiency figure; null where the chart has none. */
export function efficiencyValue(
  efficiency: null | Pick<MusicEfficiency, EfficiencyKey>,
  key: EfficiencyKey,
): null | number {
  if (!efficiency) return null;
  return efficiency[key];
}

/** An efficiency figure as the cards write it. */
export function formatEfficiency(key: EfficiencyKey, value: number): string {
  switch (key) {
    case 'feverShare':
    case 'skillShare':
      return formatPercent(value);
    case 'multiplier':
      return formatMultiplier(value);
    case 'score':
      return formatInteger(value);
  }
}
