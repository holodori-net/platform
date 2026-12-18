import type { Chart, NoteKind } from './sus.ts';

/**
 * What a chart is worth to the score, for the music pages' "score
 * efficiency" figures. The game splits a song's base score over its notes by
 * their PERFECT weight (`LiveNote`): taps and the start and end of a hold
 * 1, flicks (and holds that end in a flick) 1.05, hold relays and the combo
 * ticks while a hold is held 0.1. A part of the song is therefore worth its
 * weighted note count over the whole song's.
 *
 * The charts give the number of hold ticks (`#LONG_CONTINUE_NOTE_COUNT`) but
 * not their times; they are spread over the holds by length, which moves a
 * window's share by well under a percent (ticks are about 2 % of a song).
 */

/** Weight classes: `t` 1 (tap, hold start/end), `f` 1.05 (flicks), `r` 0.1 (relays, ticks). */
export type WeightClass = 'f' | 'r' | 't';

export const WEIGHTS: Record<WeightClass, number> = { f: 1.05, r: 0.1, t: 1 };

const classOf: Record<NoteKind, WeightClass> = {
  flick: 'f',
  holdEnd: 't',
  holdFlickEnd: 't',
  holdRelay: 'r',
  holdStart: 't',
  tap: 't',
};

/** The combo bonus: +1 % per 100 combo, at most +10 %. */
export const comboBonus = (combo: number) =>
  Math.min(Math.floor(combo / 100), 10) / 100;

/** Length of a special skill window on the list pages, in milliseconds. */
export const LIST_SKILL_MS = 10_000;
/** Deck power the list pages estimate scores for. */
export const LIST_POWER = 100_000;
/** The fixed factor of the base score: base = 2.3 × deck power × coefficients. */
export const BASE_FACTOR = 2.3;

/**
 * Every combo event of a chart in time order: whole milliseconds and the
 * weight class of each (`classes[i]` belongs to `times[i]`).
 */
export interface ChartScoring {
  classes: string;
  /** Fever charge (`0C`) and fever (`0D`) ranges, [start, end] in ms. */
  fever: [number, number] | null;
  feverCharge: [number, number] | null;
  /** Start of special skill windows 1–5 (`0B` 1–5), ms; null where missing. */
  skills: (null | number)[];
  times: number[];
}

const ms = (seconds: number) => Math.round(seconds * 1000);

function range(chart: Chart, channel: '0C' | '0D'): [number, number] | null {
  const start = chart.markers.find(
    (marker) => marker.channel === channel && marker.value === 1,
  );
  const end = chart.markers.find(
    (marker) => marker.channel === channel && marker.value === 2,
  );
  return start && end ? [ms(start.time), ms(end.time)] : null;
}

/**
 * The combo events of `chart`. `combo` is the official full-combo count
 * (master's `full_combo_note_count`); the ticks fill whatever the hit notes
 * leave of it.
 */
export function chartScoring(chart: Chart, combo = chart.combo): ChartScoring {
  const events: [number, WeightClass][] = chart.notes.map((note) => [
    note.time,
    classOf[note.kind],
  ]);
  const ticks = Math.max(0, combo - chart.notes.length);
  const holds = chart.holds
    .map((path) => ({ end: path.at(-1)!.time, start: path[0]!.time }))
    .filter((hold) => hold.end > hold.start);
  const total = holds.reduce((sum, hold) => sum + hold.end - hold.start, 0);
  if (ticks > 0 && total > 0) {
    // Largest remainder, so the shares add up to `ticks`.
    const shares = holds.map((hold) => {
      const exact = (ticks * (hold.end - hold.start)) / total;
      return { count: Math.floor(exact), hold, rest: exact % 1 };
    });
    let left = ticks - shares.reduce((sum, share) => sum + share.count, 0);
    for (const share of [...shares].sort((a, b) => b.rest - a.rest)) {
      if (left-- <= 0) break;
      share.count++;
    }
    for (const { count, hold } of shares)
      for (let index = 1; index <= count; index++)
        events.push([
          hold.start + ((hold.end - hold.start) * index) / (count + 1),
          'r',
        ]);
  }
  events.sort((a, b) => a[0] - b[0]);
  const skills = [1, 2, 3, 4, 5].map((value) => {
    const marker = chart.markers.find(
      (item) => item.channel === '0B' && item.value === value,
    );
    return marker ? ms(marker.time) : null;
  });
  return {
    classes: events.map((event) => event[1]).join(''),
    fever: range(chart, '0D'),
    feverCharge: range(chart, '0C'),
    skills,
    times: events.map((event) => ms(event[0])),
  };
}

export interface WeightedCounts {
  /** Count of each class. */
  counts: Record<WeightClass, number>;
  weighted: number;
}

/** Weighted note count of the events in [from, to) ms (all when omitted). */
export function weightedCounts(
  scoring: Pick<ChartScoring, 'classes' | 'times'>,
  from = -Infinity,
  to = Infinity,
): WeightedCounts {
  const counts: Record<WeightClass, number> = { f: 0, r: 0, t: 0 };
  scoring.times.forEach((time, index) => {
    if (time >= from && time < to)
      counts[scoring.classes[index] as WeightClass]++;
  });
  return {
    counts,
    weighted:
      counts.t * WEIGHTS.t + counts.f * WEIGHTS.f + counts.r * WEIGHTS.r,
  };
}

/** The weight-averaged combo bonus of a full combo. */
export function averageComboBonus(
  scoring: Pick<ChartScoring, 'classes'>,
): number {
  let sum = 0;
  let weights = 0;
  for (let index = 0; index < scoring.classes.length; index++) {
    const weight = WEIGHTS[scoring.classes[index] as WeightClass];
    sum += weight * comboBonus(index + 1);
    weights += weight;
  }
  return weights > 0 ? sum / weights : 0;
}

/** The song coefficient: 1 + permil / 1000 × (level − 5). */
export const songCoefficient = (permil: number, level: number) =>
  1 + (permil / 1000) * (level - 5);

export interface ScoreEfficiency {
  /** Weight-averaged combo bonus of a full combo, as a share (0.039 = +3.9 %). */
  comboBonus: number;
  /** Fever range's share of the weighted notes; null without a fever range. */
  feverShare: null | number;
  /** Song coefficient × chart coefficient. */
  multiplier: number;
  /** Estimated score at `LIST_POWER` deck power, skills `LIST_SKILL_MS` long and +100 %. */
  score: number;
  /** The five skill windows' share of the weighted notes, together. */
  skillShare: number;
}

/**
 * The list pages' fixed-condition figures: 100,000 deck power, all PERFECT,
 * each special skill 10 s long and +100 %.
 */
export function scoreEfficiency(
  scoring: ChartScoring,
  coefficients: { chart: number; song: number },
): ScoreEfficiency {
  const all = weightedCounts(scoring).weighted;
  const share = (from: number, to: number) =>
    all > 0 ? weightedCounts(scoring, from, to).weighted / all : 0;
  const skillShare = scoring.skills.reduce<number>(
    (sum, start) =>
      start === null ? sum : sum + share(start, start + LIST_SKILL_MS),
    0,
  );
  const multiplier = coefficients.song * coefficients.chart;
  const bonus = averageComboBonus(scoring);
  return {
    comboBonus: bonus,
    feverShare: scoring.fever ? share(...scoring.fever) : null,
    multiplier,
    score: Math.round(
      BASE_FACTOR * LIST_POWER * multiplier * (1 + bonus) * (1 + skillShare),
    ),
    skillShare,
  };
}
