import type { Chart, NoteCounts } from './sus.ts';

/** Window of the peak note density, in seconds (1 s spikes on chords). */
export const PEAK_WINDOW = 2;
/** Tempo segments shorter than this (seconds) are ignored in BPM summaries. */
export const MIN_SEGMENT = 1;
/**
 * A chart counts as changing tempo only when some segment differs from the
 * main BPM by more than this share; live-recorded songs drift by a few BPM
 * (m0134 moves between 182 and 194 around 190).
 */
export const BPM_TOLERANCE = 0.05;

export interface BpmSegment {
  bpm: number;
  /** Seconds; null for the last segment. */
  end: null | number;
  start: number;
}

export interface ChartStats {
  averageNps: number;
  bpm: {
    /** The BPM that lasts longest between the first and the last note. */
    main: number;
    max: number;
    min: number;
    /** Segments of at least `MIN_SEGMENT` seconds before the last note. */
    segments: BpmSegment[];
    /** True when a segment is more than `BPM_TOLERANCE` off the main BPM. */
    variable: boolean;
  };
  combo: number;
  counts: NoteCounts;
  criticalNotes: number;
  /** Seconds from the song start to the first and the last note. */
  firstNote: number;
  /** Judged notes: everything but hold ticks and ghosts. */
  hitNotes: number;
  lastNote: number;
  level: number;
  /** Most notes in any `PEAK_WINDOW`-second window, per second. */
  peakNps: number;
  /** Number of scroll speed changes. */
  scrollChanges: number;
}

const round = (value: number, digits: number) =>
  Math.round(value * 10 ** digits) / 10 ** digits;

export function chartStats(chart: Chart): ChartStats {
  const times = chart.notes.map((note) => note.time);
  const first = times[0] ?? 0;
  const last = times.at(-1) ?? 0;

  let peak = 0;
  for (let end = 0, start = 0; end < times.length; end++) {
    while (times[end]! - times[start]! >= PEAK_WINDOW - 1e-9) start++;
    peak = Math.max(peak, end - start + 1);
  }

  const segments: BpmSegment[] = chart.bpm.map((point, index) => ({
    bpm: point.bpm,
    end: chart.bpm[index + 1]?.time ?? null,
    start: point.time,
  }));
  const played = new Map<number, number>();
  for (const segment of segments) {
    const from = Math.max(segment.start, first);
    const to = Math.min(segment.end ?? last, last);
    if (to > from)
      played.set(segment.bpm, (played.get(segment.bpm) ?? 0) + to - from);
  }
  let main = chart.bpm[0]?.bpm ?? 0;
  for (const [bpm, seconds] of played)
    if (seconds > (played.get(main) ?? 0)) main = bpm;
  const kept = segments.filter(
    (segment) =>
      segment.start < last &&
      (segment.end ?? last) - segment.start >= MIN_SEGMENT,
  );
  const bpms = kept.length > 0 ? kept.map((segment) => segment.bpm) : [main];

  return {
    averageNps: last > first ? round(times.length / (last - first), 2) : 0,
    bpm: {
      main,
      max: Math.max(...bpms),
      min: Math.min(...bpms),
      segments: kept.map((segment) => ({
        bpm: segment.bpm,
        end: segment.end === null ? null : round(segment.end, 3),
        start: round(segment.start, 3),
      })),
      variable: bpms.some((bpm) => Math.abs(bpm - main) > main * BPM_TOLERANCE),
    },
    combo: chart.combo,
    counts: chart.counts,
    criticalNotes: chart.notes.filter((note) => note.critical).length,
    firstNote: round(first, 3),
    hitNotes: times.length,
    lastNote: round(last, 3),
    level: chart.level,
    peakNps: round(peak / PEAK_WINDOW, 2),
    scrollChanges: chart.speed.length,
  };
}
