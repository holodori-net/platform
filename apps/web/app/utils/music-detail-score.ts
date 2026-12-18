import {
  BASE_FACTOR,
  type ChartScoring,
  comboBonus,
  type WeightClass,
  WEIGHTS,
} from '@holodori/game-data/charts/scoring';

/**
 * The detail page's score efficiency figures (P2MusicDetail 10): the list's
 * fixed-condition figures, recomputed for the deck power and the special
 * skill lengths the reader enters.
 */

/** Deck power the section starts with. */
export const DEFAULT_POWER = 100_000;
/** The special skill lengths the game has (`LiveSpecialSkillLevel`), seconds. */
export const SKILL_SECONDS = [7, 8, 9, 10, 11, 12, 13, 14, 15] as const;
export const DEFAULT_SKILL_SECONDS = 10;
/** Highest deck power the input takes. */
export const MAX_POWER = 9_999_999;

/** Counts of each weight class and their weighted sum. */
export interface ClassTally {
  f: number;
  r: number;
  t: number;
  weighted: number;
}

export interface SkillWindow {
  /** Base score of the window at the entered power. */
  base: number;
  counts: ClassTally;
  /** 1–5. */
  index: number;
  seconds: number;
  /** Share of the song's weighted notes. */
  share: number;
  /** Start, ms. */
  start: number;
}

export interface ComboSegment {
  bonus: number;
  /** Share × bonus. */
  contribution: number;
  from: number;
  /** Share of the song's weighted notes. */
  share: number;
  to: number;
}

export interface ChartEfficiency {
  /** 2.3 × power × song × chart. */
  base: number;
  chartCoefficient: number;
  /** Weight-averaged combo bonus of a full combo (0.039 = +3.9 %). */
  comboBonus: number;
  combos: ComboSegment[];
  fever: null | {
    counts: ClassTally;
    end: number;
    /** Extra score of a successful fever at the entered power. */
    extra: number;
    share: number;
    start: number;
  };
  feverCharge: [number, number] | null;
  /** Weighted notes in each second of the song. */
  perSecond: number[];
  skills: SkillWindow[];
  /** The skill windows' shares together. */
  skillShare: number;
  songCoefficient: number;
  total: ClassTally;
}

export function tally(
  scoring: Pick<ChartScoring, 'classes' | 'times'>,
  from = -Infinity,
  to = Infinity,
): ClassTally {
  const counts = { f: 0, r: 0, t: 0 };
  scoring.times.forEach((time, index) => {
    if (time >= from && time < to)
      counts[scoring.classes[index] as WeightClass]++;
  });
  return {
    ...counts,
    weighted:
      counts.t * WEIGHTS.t + counts.f * WEIGHTS.f + counts.r * WEIGHTS.r,
  };
}

/** The combo bonus by segments of 100 combo (1–99, 100–199, …). */
export function comboSegments(
  scoring: Pick<ChartScoring, 'classes'>,
): ComboSegment[] {
  const total = [...scoring.classes].reduce(
    (sum, item) => sum + WEIGHTS[item as WeightClass],
    0,
  );
  const combo = scoring.classes.length;
  if (!combo || !total) return [];
  const segments: ComboSegment[] = [];
  for (let from = 0; from <= combo; from += 100) {
    // Combos past 1,000 all get the top bonus: one last segment.
    const top = from >= 1000;
    const to = top ? combo : Math.min(from + 99, combo);
    let weight = 0;
    for (let n = Math.max(from, 1); n <= to; n++)
      weight += WEIGHTS[scoring.classes[n - 1] as WeightClass];
    const bonus = comboBonus(Math.max(from, 1));
    const share = weight / total;
    segments.push({
      bonus,
      contribution: share * bonus,
      from: Math.max(from, 1),
      share,
      to,
    });
    if (top) break;
  }
  return segments;
}

/**
 * The figures of one chart for `power` and each skill's length in seconds
 * (`skillSeconds[i]` is SP i+1).
 */
export function chartEfficiency(
  scoring: ChartScoring,
  coefficients: { chart: number; song: number },
  options: { length: number; power: number; skillSeconds: number[] },
): ChartEfficiency {
  const total = tally(scoring);
  const base = Math.round(
    BASE_FACTOR * options.power * coefficients.song * coefficients.chart,
  );
  const share = (counts: ClassTally) =>
    total.weighted > 0 ? counts.weighted / total.weighted : 0;
  const skills = scoring.skills.flatMap((start, index) => {
    if (start === null) return [];
    const seconds = options.skillSeconds[index] ?? DEFAULT_SKILL_SECONDS;
    const counts = tally(scoring, start, start + seconds * 1000);
    const part = share(counts);
    return [
      {
        base: base * part,
        counts,
        index: index + 1,
        seconds,
        share: part,
        start,
      },
    ];
  });
  const combos = comboSegments(scoring);
  let fever: ChartEfficiency['fever'] = null;
  if (scoring.fever) {
    const counts = tally(scoring, ...scoring.fever);
    const part = share(counts);
    fever = {
      counts,
      end: scoring.fever[1],
      extra: base * part * 0.5,
      share: part,
      start: scoring.fever[0],
    };
  }
  const perSecond = Array.from(
    { length: Math.max(1, Math.ceil(options.length)) },
    () => 0,
  );
  scoring.times.forEach((time, index) => {
    const second = Math.min(perSecond.length - 1, Math.floor(time / 1000));
    perSecond[second]! += WEIGHTS[scoring.classes[index] as WeightClass];
  });
  return {
    base,
    chartCoefficient: coefficients.chart,
    comboBonus: combos.reduce((sum, item) => sum + item.contribution, 0),
    combos,
    fever,
    feverCharge: scoring.feverCharge,
    perSecond,
    skills,
    skillShare: skills.reduce((sum, item) => sum + item.share, 0),
    songCoefficient: coefficients.song,
    total,
  };
}

/** Reads a typed deck power: digits only (commas and spaces are dropped). */
export function parsePower(text: string): null | number {
  const digits = text.replace(/[\s,，_]/g, '');
  if (!/^\d{1,7}$/.test(digits)) return null;
  const value = Number(digits);
  return value > 0 && value <= MAX_POWER ? value : null;
}

/** m:ss.s for a time in ms (0:38.7). */
export function formatTenths(ms: number): string {
  const tenths = Math.round(ms / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = (tenths % 600) / 10;
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`;
}

/** m:ss for a time in ms, rounded down (0:36). */
export function formatSeconds(ms: number): string {
  const whole = Math.floor(ms / 1000);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
