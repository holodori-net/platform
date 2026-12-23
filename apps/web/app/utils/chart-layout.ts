/**
 * The music detail page's chart preview (design P2MusicDetail 7, the
 * "譜面畫法" note): the chart from `GET /music/{id}/charts/{difficulty}`
 * drawn in columns of 10 seconds, time running upwards as in the game.
 * Everything here is plain data and SVG markup, so the page and the saved
 * PNG draw the same picture.
 */

/** The chart preview as the API serves it (`charts/preview.ts`). */
export interface ChartPreviewData {
  bpm: [number, number][];
  /** Ghost guide lines; absent before preview version 3. */
  ghosts?: { color: string; points: number[][] }[];
  holds: number[][][];
  lanes: number;
  markers: [number, string, number][];
  measures: number[];
  notes: number[][];
  speed: [number, number][];
  /** Attached hold relays (hit, not drawn); absent before preview version 4. */
  ticks?: number[];
  version: number;
}

/** The time one column shows. */
export const COLUMN_MS = 10_000;
export const TRACK_HEIGHT = 650;
export const TRACK_WIDTH = 96;
export const LANE_WIDTH = 8;
/** Space left of the track for measure numbers and the fever strips. */
export const COLUMN_INSET = 28;
/** Gap between columns. */
export const COLUMN_GAP = 4;
const SPEED_X = TRACK_WIDTH + 3;
const SPEED_WIDTH = 16;
const TAG_WIDTH = 14;
const TAG_LANE = 16;

export const chartColors = {
  bpm: '#ff7aa8',
  fever: '#e879f9',
  feverCharge: '#ffb347',
  flick: '#ff5a6e',
  gold: '#ffc533',
  hold: '#3ecf8e',
  laneLine: '#ffffff10',
  measureLine: '#ffffff33',
  signature: '#d9d0d2',
  skill: '#4fd8d0',
  speed: '#6fb6ff',
  speedFast: '#cfe6ff',
  tagText: '#1f1a1c',
  tap: '#f4eff0',
  track: '#1f1a1c',
  trackDark: '#140e10',
  trackDarkBorder: '#4a3a3f',
} as const;

/** The display toggles above the preview (P2MusicDetail 7), all on by default. */
export const chartToggleGroups = {
  notes: ['tap', 'gold', 'flick', 'hold'],
  marks: ['bpm', 'skill', 'signature', 'feverCharge', 'fever'],
  speed: ['speed', 'stop', 'almostStop'],
  decor: ['ghost'],
} as const;
export type ChartToggle =
  (typeof chartToggleGroups)[keyof typeof chartToggleGroups][number];
export const chartToggles = Object.values(
  chartToggleGroups,
).flat() as readonly ChartToggle[];
export type ChartShow = Record<ChartToggle, boolean>;
export const showAll = (): ChartShow =>
  Object.fromEntries(chartToggles.map((key) => [key, true])) as ChartShow;

/** Reads stored toggles, keeping every unknown or missing one on. */
export function parseChartShow(raw: unknown): ChartShow {
  const show = showAll();
  if (typeof raw !== 'object' || raw === null) return show;
  for (const key of chartToggles) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === 'boolean') show[key] = value;
  }
  return show;
}

type Ease = 0 | 1 | 2;
interface PathPoint {
  ease: Ease;
  lane: number;
  time: number;
  width: number;
}
type NoteKind =
  'flick' | 'holdEnd' | 'holdFlickEnd' | 'holdRelay' | 'holdStart' | 'tap';
const noteKinds: readonly NoteKind[] = [
  'tap',
  'flick',
  'holdStart',
  'holdEnd',
  'holdFlickEnd',
  'holdRelay',
];

export interface ChartNoteItem {
  gold: boolean;
  /** The hold this note belongs to is gold (its start is). */
  goldHold: boolean;
  kind: NoteKind;
  lane: number;
  time: number;
  width: number;
}

export interface SpeedSpan {
  end: number;
  multiplier: number;
  start: number;
}

/** A labelled event outside the track (P2MusicChartExamples). */
export interface ChartTag {
  color: string;
  kind: 'bpm' | 'signature' | 'skill' | 'speed';
  /** The time range of a run of speed changes, drawn as a 2px bar. */
  range: null | [number, number];
  text: string;
  time: number;
}

export interface ChartModel {
  bpm: { bpm: number; time: number }[];
  /** Fever ranges: `0C` charge and `0D` fever, start to end in ms. */
  fevers: { end: number; kind: 'fever' | 'feverCharge'; start: number }[];
  ghosts: { color: string; points: PathPoint[] }[];
  holds: { gold: boolean; points: PathPoint[] }[];
  /** Time of the last note in ms (the chart length). */
  lastNote: number;
  measures: number[];
  notes: ChartNoteItem[];
  /** Beats in each measure where the time signature changes. */
  signatures: { beats: number; text: string; time: number }[];
  skills: { number: number; time: number }[];
  speed: SpeedSpan[];
  /** Number of scroll speed changes. */
  speedChanges: number;
  /** Every scroll speed change as written, `[ms, multiplier]`. */
  speedPoints: [number, number][];
  tags: ChartTag[];
  /** Times of the attached hold relays: hit, never drawn. */
  ticks: number[];
}

const point = (values: number[]): PathPoint => ({
  ease: (values[3] ?? 0) as Ease,
  lane: values[1]!,
  time: values[0]!,
  width: values[2]!,
});

/** Beats elapsed at `time` under the tempo changes. */
export function beatsAt(bpm: { bpm: number; time: number }[], time: number) {
  let beats = 0;
  for (let i = 0; i < bpm.length; i++) {
    const segment = bpm[i]!;
    if (segment.time >= time) break;
    const end = Math.min(time, bpm[i + 1]?.time ?? Infinity);
    beats += ((end - segment.time) / 60_000) * segment.bpm;
  }
  return beats;
}

/** "×0.5", "×1", "停" (a stop). */
export const formatSpeed = (multiplier: number) =>
  multiplier === 0
    ? '停'
    : `×${Number(multiplier.toPrecision(3)).toString().replace(/^0\./, '0.')}`;

/** A BPM value as written on the chart: whole, or with one decimal. */
export const formatBpmValue = (bpm: number) =>
  Number.isInteger(bpm) ? String(bpm) : String(Math.round(bpm * 10) / 10);

/**
 * Speed changes less than 0.6 s apart form a run; a run of three or more
 * gets one label (P2MusicChartExamples note).
 */
const RUN_GAP_MS = 600;

/** The label of a run of speed values (the speed before it excluded). */
export function speedRunLabel(values: number[]): string {
  const trimmed =
    values.length > 2 && values.at(-1) === 1 ? values.slice(0, -1) : values;
  const distinct = [...new Set(trimmed)];
  if (distinct.length === 2) {
    const alternates = trimmed.every(
      (value, i) => i === 0 || value !== trimmed[i - 1],
    );
    if (alternates)
      return `${formatSpeed(distinct[0]!)}⇄${formatSpeed(distinct[1]!)}`;
  }
  const rising = trimmed.every(
    (value, i) => i === 0 || value > trimmed[i - 1]!,
  );
  const falling = trimmed.every(
    (value, i) => i === 0 || value < trimmed[i - 1]!,
  );
  if (rising || falling)
    return `${formatSpeed(trimmed[0]!)}→${formatSpeed(trimmed.at(-1)!)}`;
  const min = Math.min(...values);
  const max = Math.max(...values);
  return `${formatSpeed(min)}～${formatSpeed(max)}`;
}

/** Decodes a preview into what the drawing needs. */
export function chartModel(data: ChartPreviewData): ChartModel {
  const goldStarts = new Set<string>();
  const rawNotes = data.notes.map((values) => {
    const kind = noteKinds[values[3]!] ?? 'tap';
    const gold = values[4] === 1;
    if (kind === 'holdStart' && gold)
      goldStarts.add(`${values[0]}|${values[1]}|${values[2]}`);
    return {
      gold,
      kind,
      lane: values[1]!,
      time: values[0]!,
      width: values[2]!,
    };
  });
  const holds = data.holds.map((path) => {
    const points = path.map(point);
    const first = points[0]!;
    return {
      gold: goldStarts.has(`${first.time}|${first.lane}|${first.width}`),
      points,
    };
  });
  // Which hold a hold note belongs to: the one covering its time and place.
  const goldAt = (note: { kind: NoteKind; lane: number; time: number }) => {
    if (!note.kind.startsWith('hold')) return false;
    return holds.some(
      (hold) =>
        hold.gold &&
        hold.points.some((p) => p.time === note.time && p.lane === note.lane),
    );
  };
  const notes = rawNotes.map((note) => ({ ...note, goldHold: goldAt(note) }));
  const bpm = data.bpm.map(([time, value]) => ({ bpm: value, time }));
  const lastNote = Math.max(
    0,
    ...notes.map((note) => note.time),
    ...holds.map((hold) => hold.points.at(-1)!.time),
  );

  const fevers: ChartModel['fevers'] = [];
  for (const [channel, kind] of [
    ['0C', 'feverCharge'],
    ['0D', 'fever'],
  ] as const) {
    let start: null | number = null;
    for (const [time, markerChannel, value] of data.markers) {
      if (markerChannel !== channel) continue;
      if (value === 1) start = time;
      else if (value === 2 && start !== null) {
        fevers.push({ end: time, kind, start });
        start = null;
      }
    }
  }
  const skills = data.markers
    .filter(([, channel]) => channel === '0B')
    .map(([time, , value]) => ({ number: value, time }));

  const speed: SpeedSpan[] = [];
  const changes = [...data.speed].sort((a, b) => a[0] - b[0]);
  let current = { multiplier: 1, start: 0 };
  for (const [time, multiplier] of changes) {
    if (time > current.start) speed.push({ ...current, end: time });
    current = { multiplier, start: time };
  }
  speed.push({ ...current, end: Math.max(lastNote, current.start) + 1 });

  const measures = data.measures;
  const signatures: ChartModel['signatures'] = [];
  let previous = 4;
  for (let i = 0; i + 1 < measures.length; i++) {
    const beats =
      Math.round(
        (beatsAt(bpm, measures[i + 1]!) - beatsAt(bpm, measures[i]!)) * 2,
      ) / 2;
    if (beats !== previous && beats > 0) {
      const text = Number.isInteger(beats) ? `${beats}/4` : `${beats * 2}/8`;
      signatures.push({ beats, text, time: measures[i]! });
    }
    previous = beats;
  }

  const tags: ChartTag[] = [];
  for (const change of bpm.slice(1))
    tags.push({
      color: chartColors.bpm,
      kind: 'bpm',
      range: null,
      text: formatBpmValue(change.bpm),
      time: change.time,
    });
  for (const skill of skills)
    tags.push({
      color: chartColors.skill,
      kind: 'skill',
      range: null,
      text: `SP${skill.number}`,
      time: skill.time,
    });
  for (const signature of signatures)
    tags.push({
      color: chartColors.signature,
      kind: 'signature',
      range: null,
      text: signature.text,
      time: signature.time,
    });
  let run: [number, number][] = [];
  const flush = () => {
    if (run.length >= 3)
      tags.push({
        color: chartColors.speed,
        kind: 'speed',
        range: [run[0]![0], run.at(-1)![0]],
        text: speedRunLabel(run.map(([, value]) => value)),
        time: run[0]![0],
      });
    else
      for (const [time, value] of run)
        tags.push({
          color: chartColors.speed,
          kind: 'speed',
          range: null,
          text: formatSpeed(value),
          time,
        });
    run = [];
  };
  for (const change of changes) {
    if (run.length && change[0] - run.at(-1)![0] >= RUN_GAP_MS) flush();
    run.push(change);
  }
  flush();
  tags.sort((a, b) => a.time - b.time);

  return {
    bpm,
    fevers,
    ghosts: (data.ghosts ?? []).map((ghost) => ({
      color: `#${ghost.color.slice(1, 7)}`,
      points: ghost.points.map(point),
    })),
    holds,
    lastNote,
    measures,
    notes,
    signatures,
    skills,
    speed,
    speedChanges: changes.length,
    speedPoints: changes,
    tags,
    ticks: data.ticks ?? [],
  };
}

/** The measure (1-based), BPM and speed at a time, for the hover tip. */
export function chartAt(model: ChartModel, time: number) {
  let measure = 1;
  for (let i = 0; i < model.measures.length; i++)
    if (model.measures[i]! <= time) measure = i + 1;
  let bpm = model.bpm[0]?.bpm ?? 0;
  for (const change of model.bpm) if (change.time <= time) bpm = change.bpm;
  const span = model.speed.find(
    (item) => item.start <= time && time < item.end,
  );
  return { bpm, measure, speed: span?.multiplier ?? 1 };
}

/** The visible toggle of a note. */
function noteToggle(note: ChartNoteItem): ChartToggle {
  if (note.kind === 'flick' || note.kind === 'holdFlickEnd') return 'flick';
  if (note.kind.startsWith('hold')) return note.goldHold ? 'gold' : 'hold';
  return note.gold ? 'gold' : 'tap';
}

// ——— Column layout ———

/** Width of the text of a tag at 10px bold, close enough for stacking. */
export function tagLength(text: string) {
  let width = 0;
  for (const char of text) {
    if ('→⇄～'.includes(char)) width += 11;
    else if (char === '停') width += 10;
    else if (char === '×') width += 6.5;
    else if ('.'.includes(char)) width += 3;
    else if (char === '/') width += 4;
    else width += 6.2;
  }
  return Math.max(25, Math.round(width + 10));
}

export interface PlacedTag extends ChartTag {
  lane: number;
  /** Height of the tag box (its text runs vertically). */
  length: number;
  /** Top of the tag box in the column. */
  top: number;
  /** Where the event is in the column. */
  y: number;
}

export interface ChartColumn {
  end: number;
  hasSpeedBar: boolean;
  /** Of the track: the whole time of the column (px). */
  height: number;
  index: number;
  lanes: number;
  /** Measure numbers with their line, those too close together skipped. */
  measureLabels: { number: number; y: number }[];
  start: number;
  tags: PlacedTag[];
  /** Width of the whole column box, labels included. */
  width: number;
}

/** What a column shows: `start` at its bottom, `end` at its top. */
export type ColumnTime = Pick<ChartColumn, 'end' | 'height' | 'start'>;
/** y of a time in a column (time runs upwards). */
export const yAt = ({ end, height, start }: ColumnTime, time: number) =>
  height - ((time - start) / (end - start)) * height;
/** The time at a y in a column. */
export const timeAtY = ({ end, height, start }: ColumnTime, y: number) =>
  start + (1 - y / height) * (end - start);
/** The index of the column that shows a time, the nearest one outside. */
export function columnAt(columns: ColumnTime[], time: number) {
  const { end, start } = columns[0]!;
  const index = Math.floor((time - start) / (end - start));
  return Math.min(columns.length - 1, Math.max(0, index));
}

/**
 * Which toggles have something to show in this chart. The toggles above the
 * preview and the saved image's legend list only these (P2MusicDetail 7), so
 * a song without a time signature change has no 拍號 entry.
 */
export function chartPresence(model: ChartModel): ChartShow {
  const present = Object.fromEntries(
    chartToggles.map((key) => [key, false]),
  ) as ChartShow;
  for (const note of model.notes) present[noteToggle(note)] = true;
  for (const hold of model.holds) present[hold.gold ? 'gold' : 'hold'] = true;
  for (const fever of model.fevers) present[fever.kind] = true;
  for (const span of model.speed)
    if (span.multiplier === 0) present.stop = true;
    else if (span.multiplier < 0.1) present.almostStop = true;
  present.bpm = model.bpm.length > 1;
  present.skill = model.skills.length > 0;
  present.signature = model.signatures.length > 0;
  present.speed = model.speedChanges > 0;
  present.ghost = model.ghosts.length > 0;
  return present;
}

/** Which tags are drawn under the toggles. */
const tagShown = (tag: ChartTag, show: ChartShow) =>
  tag.kind === 'bpm'
    ? show.bpm
    : tag.kind === 'skill'
      ? show.skill
      : tag.kind === 'signature'
        ? show.signature
        : show.speed;

/**
 * Lays out every column: measure labels, tags in lanes, widths. Taller columns
 * have more space between the notes.
 */
export function chartColumns(
  model: ChartModel,
  show: ChartShow,
  height = TRACK_HEIGHT,
): ChartColumn[] {
  const hasSpeedBar = show.speed && model.speedChanges > 0;
  const tagX = hasSpeedBar ? SPEED_X + SPEED_WIDTH + 4 : TRACK_WIDTH + 4;
  const length = Math.max(1, Math.ceil((model.lastNote + 1) / COLUMN_MS));
  return Array.from({ length }, (_, index) => {
    const start = index * COLUMN_MS;
    const end = start + COLUMN_MS;
    const measureLabels: ChartColumn['measureLabels'] = [];
    model.measures.forEach((time, i) => {
      if (time < start || time >= end) return;
      const y = yAt({ end, height, start }, time);
      const last = measureLabels.at(-1);
      if (last && last.y - y < 14) return;
      measureLabels.push({ number: i + 1, y });
    });
    const tags: PlacedTag[] = [];
    const laneTops: number[] = [];
    for (const tag of model.tags) {
      if (tag.time < start || tag.time >= end || !tagShown(tag, show)) continue;
      const y = yAt({ end, height, start }, tag.time);
      const length = tagLength(tag.text);
      const top = Math.min(height - length, Math.max(0, y - length / 2));
      let lane = laneTops.findIndex((laneTop) => top + length + 2 <= laneTop);
      if (lane < 0) lane = laneTops.length;
      laneTops[lane] = top;
      tags.push({ ...tag, lane, length, top, y });
    }
    const lanes = laneTops.length;
    const right = lanes
      ? tagX + TAG_LANE * lanes + 1
      : hasSpeedBar
        ? SPEED_X + SPEED_WIDTH + 4
        : TRACK_WIDTH + 20;
    return {
      end,
      hasSpeedBar,
      height,
      index,
      lanes,
      measureLabels,
      start,
      tags,
      width: COLUMN_INSET + Math.max(TRACK_WIDTH + 20, right),
    };
  });
}

// ——— SVG ———

const r1 = (value: number) => Math.round(value * 10) / 10;
const ease = (kind: Ease, u: number) =>
  kind === 1 ? u * u : kind === 2 ? 1 - (1 - u) * (1 - u) : u;
const STEPS = 12;

/** The outline of a hold or ghost path in one column. */
export function pathPolygon(points: PathPoint[], column: ColumnTime): string {
  // A stretched curve gets more points, so it stays round.
  const curve = Math.ceil(STEPS * Math.max(1, column.height / TRACK_HEIGHT));
  const left: string[] = [];
  const right: string[] = [];
  const add = (time: number, lane: number, width: number) => {
    const y = r1(yAt(column, time));
    left.push(`${r1(lane * LANE_WIDTH + 0.5)},${y}`);
    right.push(`${r1((lane + width) * LANE_WIDTH - 0.5)},${y}`);
  };
  points.forEach((from, i) => {
    const to = points[i + 1];
    if (!to) {
      if (i === 0) add(from.time, from.lane, from.width);
      return;
    }
    const steps = from.ease === 0 ? 1 : curve;
    for (let step = i === 0 ? 0 : 1; step <= steps; step++) {
      const u = step / steps;
      const e = ease(from.ease, u);
      add(
        from.time + (to.time - from.time) * u,
        from.lane + (to.lane - from.lane) * e,
        from.width + (to.width - from.width) * e,
      );
    }
  });
  return [...left, ...right.reverse()].join(' ');
}

const inColumn = (start: number, end: number, from: number, to: number) =>
  to >= start - 200 && from <= end + 200;

/** The track of one column: lanes, measures, holds, notes, lines. */
export function trackSvg(
  model: ChartModel,
  column: ChartColumn,
  show: ChartShow,
): string {
  const { end, start } = column;
  const out: string[] = [];
  for (let x = 16; x < TRACK_WIDTH; x += 16)
    out.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${column.height}" stroke="${chartColors.laneLine}"/>`,
    );
  for (const time of model.measures) {
    if (time < start || time > end) continue;
    const y = r1(yAt(column, time));
    out.push(
      `<line x1="0" y1="${y}" x2="${TRACK_WIDTH}" y2="${y}" stroke="${chartColors.measureLine}"/>`,
    );
  }
  for (const span of model.speed) {
    const kind =
      span.multiplier === 0
        ? 'stop'
        : span.multiplier < 0.1
          ? 'almostStop'
          : null;
    if (!kind || !show[kind] || !inColumn(start, end, span.start, span.end))
      continue;
    const top = r1(yAt(column, span.end));
    const height = r1(yAt(column, span.start) - top);
    out.push(
      `<rect x="0" y="${top}" width="${TRACK_WIDTH}" height="${height}" fill="${chartColors.speed}" fill-opacity="${kind === 'stop' ? '.28' : '.13'}"/>`,
    );
  }
  if (show.ghost)
    for (const ghost of model.ghosts) {
      const first = ghost.points[0]!.time;
      const last = ghost.points.at(-1)!.time;
      if (!inColumn(start, end, first, last)) continue;
      out.push(
        `<polygon points="${pathPolygon(ghost.points, column)}" fill="${ghost.color}" fill-opacity=".2" stroke="${ghost.color}" stroke-opacity=".5" stroke-width="1"/>`,
      );
    }
  for (const hold of model.holds) {
    if (!show[hold.gold ? 'gold' : 'hold']) continue;
    const first = hold.points[0]!.time;
    const last = hold.points.at(-1)!.time;
    if (!inColumn(start, end, first, last)) continue;
    const color = hold.gold ? chartColors.gold : chartColors.hold;
    out.push(
      `<polygon points="${pathPolygon(hold.points, column)}" fill="${color}" fill-opacity=".32" stroke="${color}" stroke-opacity=".55" stroke-width="1"/>`,
    );
  }
  for (const note of model.notes) {
    if (note.time < start - 200 || note.time > end + 200) continue;
    if (!show[noteToggle(note)]) continue;
    const y = yAt(column, note.time);
    const x = note.lane * LANE_WIDTH + 0.5;
    const width = note.width * LANE_WIDTH - 1;
    if (note.kind === 'holdRelay') {
      const color = note.goldHold ? chartColors.gold : chartColors.hold;
      out.push(
        `<rect x="${x}" y="${r1(y - 1)}" width="${width}" height="2" rx="1" fill="${color}" fill-opacity=".9"/>`,
      );
      continue;
    }
    const flick = note.kind === 'flick' || note.kind === 'holdFlickEnd';
    const fill =
      note.gold || (note.goldHold && note.kind !== 'holdFlickEnd')
        ? chartColors.gold
        : flick
          ? chartColors.flick
          : note.kind === 'tap'
            ? chartColors.tap
            : chartColors.hold;
    out.push(
      `<rect x="${x}" y="${r1(y - 1.5)}" width="${width}" height="3" rx="1" fill="${fill}"/>`,
    );
    if (flick) {
      const cx = r1(x - 0.5 + (note.width * LANE_WIDTH) / 2);
      out.push(
        `<path d="M${cx - 3} ${r1(y - 3)} L${cx} ${r1(y - 6.5)} L${cx + 3} ${r1(y - 3)}" fill="none" stroke="${chartColors.flick}" stroke-width="1.3"/>`,
      );
    }
  }
  const line = (time: number, color: string) => {
    const y = r1(yAt(column, time));
    out.push(
      `<line x1="0" y1="${y}" x2="${TRACK_WIDTH}" y2="${y}" stroke="${color}" stroke-width="1.5" stroke-opacity=".6"/>`,
    );
  };
  if (show.bpm)
    for (const change of model.bpm.slice(1))
      if (change.time >= start && change.time < end)
        line(change.time, chartColors.bpm);
  if (show.skill)
    for (const skill of model.skills)
      if (skill.time >= start && skill.time < end)
        line(skill.time, chartColors.skill);
  return out.join('');
}

/** The speed bar right of the track: blue width = multiplier, 8px = ×1. */
export function speedBarSvg(model: ChartModel, column: ChartColumn): string {
  const { end, start } = column;
  const out: string[] = [];
  for (const span of model.speed) {
    if (span.end <= start || span.start >= end) continue;
    const top = r1(Math.max(0, yAt(column, span.end)));
    const bottom = r1(Math.min(column.height, yAt(column, span.start)));
    if (bottom <= top) continue;
    const fast = span.multiplier > 2;
    const width = fast ? SPEED_WIDTH : r1(span.multiplier * 8);
    if (width <= 0) continue;
    out.push(
      `<rect x="0" y="${top}" width="${width}" height="${r1(bottom - top)}" fill="${fast ? chartColors.speedFast : chartColors.speed}"/>`,
    );
  }
  for (const [x, alpha] of [
    [4, '1a'],
    [8, '40'],
    [12, '1a'],
  ] as const)
    out.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${column.height}" stroke="#ffffff${alpha}" stroke-width="1"/>`,
    );
  return out.join('');
}

const escapeXml = (text: string) =>
  text.replace(/[<>&"]/g, (char) => `&#${char.charCodeAt(0)};`);

export interface ColumnSvgOptions {
  /** Colour of the measure numbers and the time under the column. */
  labelColor: string;
  /** The track's border (dark mode), or null. */
  trackBorder: null | string;
  trackFill: string;
}

/**
 * One column as a standalone SVG: track, speed bar, fever strips, measure
 * numbers, tags and the start time underneath (20px). Used as is on the
 * page and composed into the saved image.
 */
export function columnSvg(
  model: ChartModel,
  column: ChartColumn,
  show: ChartShow,
  options: ColumnSvgOptions,
  clock: (ms: number) => string,
): string {
  const { end, index, start } = column;
  const height = column.height + 20;
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${column.width}" height="${height}" viewBox="0 0 ${column.width} ${height}" font-family="'Noto Sans','Noto Sans TC','Noto Sans JP',system-ui,sans-serif">`,
    `<defs><clipPath id="c${index}"><rect width="${TRACK_WIDTH}" height="${column.height}" rx="6"/></clipPath></defs>`,
  ];
  // Fever strips left of the track.
  for (const fever of model.fevers) {
    if (!show[fever.kind] || fever.end <= start || fever.start >= end) continue;
    const top = r1(Math.max(0, yAt(column, fever.end)));
    const bottom = r1(Math.min(column.height, yAt(column, fever.start)));
    out.push(
      `<rect x="${COLUMN_INSET - 6}" y="${top}" width="4" height="${r1(bottom - top)}" rx="2" fill="${chartColors[fever.kind]}"/>`,
    );
  }
  out.push(
    `<g transform="translate(${COLUMN_INSET} 0)">`,
    `<rect width="${TRACK_WIDTH}" height="${column.height}" rx="6" fill="${options.trackFill}"${options.trackBorder ? ` stroke="${options.trackBorder}"` : ''}/>`,
    `<g clip-path="url(#c${index})">${trackSvg(model, column, show)}</g>`,
  );
  if (options.trackBorder)
    out.push(
      `<rect x=".5" y=".5" width="${TRACK_WIDTH - 1}" height="${column.height - 1}" rx="5.5" fill="none" stroke="${options.trackBorder}"/>`,
    );
  if (column.hasSpeedBar) {
    out.push(
      `<svg x="${SPEED_X}" y="0" width="${SPEED_WIDTH}" height="${column.height}" overflow="hidden"><rect width="${SPEED_WIDTH}" height="${column.height}" rx="3" fill="${options.trackFill}"/>${speedBarSvg(model, column)}</svg>`,
    );
    for (const tag of column.tags) {
      if (!tag.range) continue;
      const top = r1(Math.max(0, yAt(column, tag.range[1])));
      const bottom = r1(Math.min(column.height, yAt(column, tag.range[0])));
      out.push(
        `<rect x="${SPEED_X + SPEED_WIDTH + 1}" y="${top}" width="2" height="${Math.max(1, r1(bottom - top))}" rx="1" fill="${chartColors.speed}"/>`,
      );
    }
  }
  // Tag text reads bottom to top, like chart time, baseline to the right.
  const tagX = column.hasSpeedBar ? SPEED_X + SPEED_WIDTH + 4 : TRACK_WIDTH + 4;
  for (const tag of column.tags) {
    const x = tagX + tag.lane * TAG_LANE;
    out.push(
      `<rect x="${TRACK_WIDTH}" y="${r1(tag.y - 0.5)}" width="${x - TRACK_WIDTH + 1}" height="1" fill="${tag.color}" opacity=".7"/>`,
      `<rect x="${x}" y="${r1(tag.top)}" width="${TAG_WIDTH}" height="${tag.length}" rx="3" fill="${tag.color}" fill-opacity=".75"/>`,
      `<text transform="translate(${x + TAG_WIDTH - 3.5} ${r1(tag.top + tag.length / 2)}) rotate(-90)" text-anchor="middle" font-size="10" font-weight="700" fill="${chartColors.tagText}">${escapeXml(tag.text)}</text>`,
    );
  }
  for (const label of column.measureLabels)
    out.push(
      `<text x="-9" y="${r1(Math.max(11, label.y - 3))}" text-anchor="end" font-size="11" font-weight="700" fill="${options.labelColor}" style="font-variant-numeric:tabular-nums">${label.number}</text>`,
    );
  out.push(
    `<text x="0" y="${column.height + 17}" font-size="11" fill="${options.labelColor}" style="font-variant-numeric:tabular-nums">${clock(start)}</text>`,
    '</g></svg>',
  );
  return out.join('');
}

/** "0:45.4": a time to the tenth of a second, rounded down. */
export function formatChartTenths(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100));
  const seconds = Math.floor(tenths / 10);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${tenths % 10}`;
}
