import type { Chart, HoldEase, NoteKind } from './sus.ts';

/**
 * A compact chart for drawing a preview on the client (3–9 KB gzipped per
 * chart). Times are whole milliseconds from the song start. Attached relays
 * (`ChartNote.attached`) are left out of both lists: the game draws neither
 * the tick nor a bend through its placeholder lane.
 *
 * - `notes`: `[time, lane, width, kind]`, plus a trailing `1` for a gold note;
 *   kind is the index in `PREVIEW_NOTE_KINDS`.
 * - `holds`: paths of `[time, lane, width]` points, plus a trailing ease
 *   (1 in, 2 out) for the segment that starts at the point.
 * - `ghosts`: guide lines (not judged), each a `#RRGGBBAA` colour and
 *   points packed like `holds`.
 * - `ticks`: times of the attached relays, which are not drawn but are hit
 *   (combo, and the hold relay sound of the playback).
 * - `bpm`: `[time, bpm]`; `speed`: `[time, multiplier]`; `measures`: start
 *   times; `markers`: `[time, channel, value]`.
 */
export interface ChartPreview {
  bpm: [number, number][];
  ghosts: { color: string; points: number[][] }[];
  holds: number[][][];
  lanes: number;
  markers: [number, string, number][];
  measures: number[];
  notes: number[][];
  speed: [number, number][];
  ticks: number[];
  version: 4;
}

export const PREVIEW_NOTE_KINDS: readonly NoteKind[] = [
  'tap',
  'flick',
  'holdStart',
  'holdEnd',
  'holdFlickEnd',
  'holdRelay',
];

const eases: Record<HoldEase, number> = { in: 1, linear: 0, out: 2 };
const ms = (seconds: number) => Math.round(seconds * 1000);

const packPoint = (point: {
  ease: HoldEase;
  lane: number;
  time: number;
  width: number;
}) => {
  const values = [ms(point.time), point.lane, point.width];
  const ease = eases[point.ease];
  return ease === 0 ? values : [...values, ease];
};

export function chartPreview(chart: Chart): ChartPreview {
  return {
    bpm: chart.bpm.map((point) => [ms(point.time), point.bpm]),
    ghosts: chart.ghosts.map((path) => ({
      color: path.color,
      points: path.points.map(packPoint),
    })),
    holds: chart.holds.map((path) =>
      path.filter((point) => point.kind !== 'tick').map(packPoint),
    ),
    lanes: 12,
    markers: chart.markers.map((marker) => [
      ms(marker.time),
      marker.channel,
      marker.value,
    ]),
    measures: chart.measures.map(ms),
    notes: chart.notes
      .filter((note) => !note.attached)
      .map((note) => {
        const values = [
          ms(note.time),
          note.lane,
          note.width,
          PREVIEW_NOTE_KINDS.indexOf(note.kind),
        ];
        return note.critical ? [...values, 1] : values;
      }),
    speed: chart.speed.map((point) => [ms(point.time), point.multiplier]),
    ticks: chart.notes
      .filter((note) => note.attached)
      .map((note) => ms(note.time)),
    version: 4,
  };
}
