import { z } from 'zod';

/**
 * Reads the game's song charts (`chart_{musicId}_{difficulty}.sus`, a
 * TextAsset per difficulty). The files are a variant of the SUS format:
 *
 * - `#mmmCC:data` lines place events in measure `mmm`; `data` is a row of
 *   two-character slots spread evenly over the measure, `00` meaning empty.
 * - Inside `data`, `0x` followed by two base-62 digits (`0-9a-zA-Z`) stands
 *   for that many empty slots, so `0x0313` is `00 00 00 13`.
 * - Channels: `02` measure length in beats (from that measure on), `08` BPM
 *   change (ids defined by `#BPMzz`), `0A` scroll speed change (multipliers
 *   defined by `#NMSzz`), `0B`/`0C`/`0D` game markers, `1x` tap in lane `x`
 *   (type `2` gold; type `3` marks a hold relay at the same place as an
 *   attached tick), `3xy` hold point in lane `x` on hold slot `y`, `5x` direction of the note
 *   in lane `x` (`1` flick; `2` and `6` ease the hold segment that starts
 *   there), `6xy{color}` ghost guide lines in lane `x` on guide slot `y`,
 *   coloured by `#COLOR{color}` (types `1` start, `2` end, `3` relay are
 *   counted as `#GHOST_NOTE_COUNT`; `7` and `4` at a start or relay ease the
 *   segment from there in or out; never judged).
 * - Positions are base-36 digits from `2`; a slot value is a type digit and a
 *   base-36 width. Up to format 2 the unit is a lane (`2`–`d`, 12 lanes);
 *   from format 4 (`#VISION_SUS_FORMAT_VERSION 4.0.0`) it is half a lane
 *   (`2`–`p`). The formats can differ within one song.
 * - The header counts every kind of note (`#NORMAL_NOTE_COUNT` …); the
 *   parser checks its own counts against them.
 *
 * `#REQUEST "ticks_per_beat"` is not reliable (some charts say 0); notes
 * are matched at 1/480 beat, the resolution the charts are written in.
 */

export const chartDifficulties = ['easy', 'normal', 'hard', 'expert'] as const;
export type ChartDifficulty = (typeof chartDifficulties)[number];

export const LANES = 12;

export type NoteKind =
  'flick' | 'holdEnd' | 'holdFlickEnd' | 'holdRelay' | 'holdStart' | 'tap';

export interface ChartNote {
  /**
   * Set on a hold relay with a tap of type 3 at the same place: an attached
   * tick. It counts for the combo, but its lane and width are placeholders;
   * the game neither draws it nor bends the hold through it.
   */
  attached?: true;
  /** Gold (critical) note. */
  critical: boolean;
  kind: NoteKind;
  /** Leftmost lane, 0–11; format 4 can place a note on half a lane. */
  lane: number;
  /** Seconds from the start of the song. */
  time: number;
  /** Lanes covered, 1–12. */
  width: number;
}

/**
 * How a hold segment moves from its point to the next one: straight, or
 * eased in or out (SUS convention: direction 2 eases in, 6 eases out).
 */
export type HoldEase = 'in' | 'linear' | 'out';

export interface HoldPoint {
  ease: HoldEase;
  /**
   * `bend` points shape the path without a note; `tick` points are attached
   * relays (see `ChartNote.attached`), which do not shape it.
   */
  kind: 'bend' | 'end' | 'relay' | 'start' | 'tick';
  lane: number;
  time: number;
  width: number;
}

/** A ghost guide line: decoration the game draws under the notes. */
export interface ChartGhost {
  /** `#RRGGBBAA` from the chart's `#COLOR` table. */
  color: string;
  points: { ease: HoldEase; lane: number; time: number; width: number }[];
}

/** Markers the game places in every chart (`0B` 1–5, `0C` and `0D` 1 = start, 2 = end). */
export interface ChartMarker {
  channel: '0B' | '0C' | '0D';
  time: number;
  value: number;
}

export interface NoteCounts {
  damage: number;
  flick: number;
  ghost: number;
  holdEnd: number;
  holdFlickEnd: number;
  holdRelay: number;
  holdStart: number;
  /** Combo ticks while a hold is held; part of the combo, not hit notes. */
  holdTick: number;
  tap: number;
}

export interface Chart {
  /** Tempo changes, the first at time 0. */
  bpm: { bpm: number; time: number }[];
  /** Full-combo count (`#FULL_COMBO_NOTE_COUNT`). */
  combo: number;
  counts: NoteCounts;
  /** Ghost guide lines (not judged). */
  ghosts: ChartGhost[];
  holds: HoldPoint[][];
  /**
   * `#SCORE_LEVEL` of the file. It differs from the level master gives the
   * difficulty in most charts (m0001 expert: 20 here, 22 in master); pages
   * show master's.
   */
  level: number;
  markers: ChartMarker[];
  /** Start time of every measure up to the last note. */
  measures: number[];
  musicId: string;
  /** Hit notes (no hold ticks, no ghosts), by time. */
  notes: ChartNote[];
  /** Scroll speed changes (multiplier of the player's speed). */
  speed: { multiplier: number; time: number }[];
}

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

const base62 = (pair: string) => {
  const high = DIGITS.indexOf(pair[0]!);
  const low = DIGITS.indexOf(pair[1]!);
  if (high < 0 || low < 0) throw new Error(`bad run length 0x${pair}`);
  return high * 62 + low;
};

/** Expands the `0xNN` runs of empty slots. */
export const expandSlots = (data: string): string =>
  data.replace(/0x([0-9a-zA-Z]{2})/g, (_, pair: string) =>
    '00'.repeat(base62(pair)),
  );

const count = z.coerce.number().int().nonnegative();
const headerSchema = z.object({
  DAMAGE_NOTE_COUNT: count,
  FLICK_NOTE_COUNT: count,
  FULL_COMBO_NOTE_COUNT: count,
  GHOST_NOTE_COUNT: count,
  LONG_CONTINUE_NOTE_COUNT: count,
  LONG_END_NOTE_COUNT: count,
  LONG_FLICK_END_NOTE_COUNT: count,
  LONG_RELAY_NOTE_COUNT: count,
  LONG_START_NOTE_COUNT: count,
  MUSIC_ID: z.string().regex(/^m\d+$/),
  NORMAL_NOTE_COUNT: count,
  SCORE_LEVEL: count,
});

interface Event {
  /**
   * The moment in 1/480 beats: events of one note can sit on rows of
   * different resolutions, a fraction of a tick apart.
   */
  at: string;
  /** Beats from the start of the song. */
  beat: number;
  channel: string;
  value: string;
}

const TICKS_PER_BEAT = 480;

/** How many position units make a lane in the chart's format. */
const unitsPerLane = (version: string | undefined) =>
  parseInt(version ?? '1', 10) >= 4 ? 2 : 1;

const lanes = (digit: string, units: number) => {
  const lane = (parseInt(digit, 36) - 2) / units;
  if (!(lane >= 0 && lane < LANES)) throw new Error(`bad lane ${digit}`);
  return lane;
};
const width = (digit: string, lane: number, units: number) => {
  const value = parseInt(digit, 36) / units;
  if (!(value > 0 && lane + value <= LANES))
    throw new Error(`bad width ${digit} at lane ${lane}`);
  return value;
};

/** Parses one chart and checks its note counts against the header. */
export function parseSus(text: string): Chart {
  const header: Record<string, string> = {};
  const bpmIds = new Map<string, number>();
  const speedIds = new Map<string, number>();
  const colors = new Map<string, string>();
  const lengths = new Map<number, number>();
  const rows: { channel: string; data: string; measure: number }[] = [];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    let match = /^#(BPM|NMS)([0-9a-zA-Z]{2}):\s*(\S+)$/.exec(line);
    if (match) {
      const value = Number(match[3]);
      if (!Number.isFinite(value)) throw new Error(`bad value in ${line}`);
      (match[1] === 'BPM' ? bpmIds : speedIds).set(match[2]!, value);
      continue;
    }
    match = /^#COLOR([0-9a-zA-Z]{4}):\s*([0-9a-fA-F]{8})$/.exec(line);
    if (match) {
      colors.set(match[1]!, `#${match[2]!.toUpperCase()}`);
      continue;
    }
    match = /^#(\d{3})02:\s*(\S+)$/.exec(line);
    if (match) {
      const beats = Number(match[2]);
      if (!(beats > 0)) throw new Error(`bad measure length in ${line}`);
      lengths.set(Number(match[1]), beats);
      continue;
    }
    match = /^#(\d{3})([0-9a-zA-Z]+):\s*(\S*)$/.exec(line);
    if (match) {
      rows.push({
        channel: match[2]!,
        data: expandSlots(match[3]!),
        measure: Number(match[1]),
      });
      continue;
    }
    match = /^#([A-Z_]+)\s+(.*)$/.exec(line);
    if (match) header[match[1]!] = match[2]!.trim();
  }
  const head = headerSchema.parse(header);
  const units = unitsPerLane(header.VISION_SUS_FORMAT_VERSION);

  const lastMeasure = Math.max(0, ...rows.map((row) => row.measure));
  const starts: { beat: number; beats: number }[] = [];
  let beat = 0;
  let beats = 4;
  for (let measure = 0; measure <= lastMeasure + 1; measure++) {
    beats = lengths.get(measure) ?? beats;
    starts.push({ beat, beats });
    beat += beats;
  }

  const events: Event[] = [];
  for (const { channel, data, measure } of rows) {
    if (data.length % 2 !== 0)
      throw new Error(`odd slot data in measure ${measure} ${channel}`);
    const slots = data.length / 2;
    const start = starts[measure]!;
    for (let index = 0; index < slots; index++) {
      const value = data.slice(index * 2, index * 2 + 2);
      if (value === '00') continue;
      const at = start.beat + (index / slots) * start.beats;
      events.push({
        at: String(Math.round(at * TICKS_PER_BEAT)),
        beat: at,
        channel,
        value,
      });
    }
  }

  const bpmEvents = events
    .filter((event) => event.channel === '08')
    .map((event) => {
      const bpm = bpmIds.get(event.value);
      if (bpm === undefined) throw new Error(`undefined BPM ${event.value}`);
      return { beat: event.beat, bpm };
    })
    .sort((a, b) => a.beat - b.beat);
  if (bpmEvents[0]?.beat !== 0) throw new Error('no BPM at the start');
  const tempo: { beat: number; bpm: number; time: number }[] = [];
  for (const event of bpmEvents) {
    const previous = tempo.at(-1);
    const time = previous
      ? previous.time + ((event.beat - previous.beat) * 60) / previous.bpm
      : 0;
    if (previous?.beat === event.beat) tempo.pop();
    tempo.push({ ...event, time });
  }
  const timeOf = (at: number) => {
    let segment = tempo[0]!;
    for (const next of tempo) if (next.beat <= at) segment = next;
    return segment.time + ((at - segment.beat) * 60) / segment.bpm;
  };

  // Taps and directions by moment, lane and width.
  const taps = new Map<string, Set<string>>();
  const flicks = new Map<string, number>();
  const eases = new Map<string, HoldEase>();
  const holdPoints = new Map<string, (Event & { key: string })[]>();
  const ghostPoints = new Map<string, (Event & { key: string })[]>();
  const ghostEases = new Map<string, HoldEase>();
  for (const event of events) {
    const [type, size] = [event.value[0]!, event.value[1]!];
    const kind = event.channel[0];
    if (kind === '1' && event.channel.length === 2) {
      const key = `${event.at}|${event.channel[1]}|${size}`;
      const types = taps.get(key) ?? new Set();
      taps.set(key, types.add(type));
    } else if (kind === '5' && event.channel.length === 2) {
      const key = `${event.at}|${event.channel[1]}|${size}`;
      if (type === '1') flicks.set(key, (flicks.get(key) ?? 0) + 1);
      else if (type === '2') eases.set(key, 'in');
      else if (type === '6') eases.set(key, 'out');
    } else if (kind === '3' && event.channel.length === 3) {
      const slot = event.channel[2]!;
      const key = `${event.at}|${event.channel[1]}|${size}`;
      const list = holdPoints.get(slot) ?? [];
      holdPoints.set(slot, [...list, { ...event, key }]);
    } else if (kind === '6' && event.channel.length === 7) {
      const slot = event.channel.slice(2);
      const key = `${event.at}|${event.channel[1]}|${size}`;
      if (type === '7') ghostEases.set(`${slot}|${key}`, 'in');
      else if (type === '4') ghostEases.set(`${slot}|${key}`, 'out');
      else {
        const list = ghostPoints.get(slot) ?? [];
        ghostPoints.set(slot, [...list, { ...event, key }]);
      }
    } else if (!/^0[2ABCD8]$/.test(event.channel)) {
      throw new Error(`unknown channel ${event.channel}`);
    }
  }

  const notes: ChartNote[] = [];
  const holds: HoldPoint[][] = [];
  const onHold = new Set<string>();
  const place = (key: string, time: number) => {
    const [, laneDigit, size] = key.split('|') as [string, string, string];
    const lane = lanes(laneDigit, units);
    return { lane, time, width: width(size, lane, units) };
  };
  for (const points of holdPoints.values()) {
    points.sort((a, b) => a.beat - b.beat);
    let path: HoldPoint[] | null = null;
    for (const point of points) {
      const type = point.value[0];
      const position = place(point.key, timeOf(point.beat));
      const ease = eases.get(point.key) ?? 'linear';
      const critical = taps.get(point.key)?.has('2') ?? false;
      if (type === '1') {
        if (path) throw new Error(`hold without end at ${point.at}`);
        path = [{ ...position, ease, kind: 'start' }];
        notes.push({ ...position, critical, kind: 'holdStart' });
      } else if (!path) {
        throw new Error(`hold point without start at ${point.at}`);
      } else if (type === '2') {
        path.push({ ...position, ease: 'linear', kind: 'end' });
        holds.push(path);
        path = null;
        const flicked = flicks.get(point.key) ?? 0;
        if (flicked > 0) flicks.set(point.key, flicked - 1);
        notes.push({
          ...position,
          critical,
          kind: flicked > 0 ? 'holdFlickEnd' : 'holdEnd',
        });
      } else if (type === '5') {
        // A bend is no note: a tap at the same place stays a tap.
        path.push({ ...position, ease, kind: 'bend' });
        continue;
      } else if (type === '3') {
        const attached = taps.get(point.key)?.has('3') ?? false;
        path.push({ ...position, ease, kind: attached ? 'tick' : 'relay' });
        notes.push({
          ...position,
          ...(attached ? { attached: true } : {}),
          critical,
          kind: 'holdRelay',
        });
      } else {
        throw new Error(`unknown hold point type ${type}`);
      }
      onHold.add(point.key);
    }
    if (path) throw new Error('hold without end at the end of the chart');
  }
  // Ghost paths by guide slot and colour; an end and a start at the same
  // moment close one path and open the next.
  const ghosts: ChartGhost[] = [];
  const order: Record<string, number> = { '1': 2, '2': 0, '3': 1 };
  for (const [slot, points] of ghostPoints) {
    points.sort(
      (a, b) => a.beat - b.beat || order[a.value[0]!]! - order[b.value[0]!]!,
    );
    const color = colors.get(slot.slice(1));
    if (!color) throw new Error(`undefined colour ${slot.slice(1)}`);
    let path: ChartGhost | null = null;
    for (const point of points) {
      const type = point.value[0];
      const position = place(point.key, timeOf(point.beat));
      const ease = ghostEases.get(`${slot}|${point.key}`) ?? 'linear';
      if (type === '1') {
        if (path) throw new Error(`ghost without end at ${point.at}`);
        path = { color, points: [{ ...position, ease }] };
      } else if (!path) {
        throw new Error(`ghost point without start at ${point.at}`);
      } else if (type === '3') {
        path.points.push({ ...position, ease });
      } else if (type === '2') {
        path.points.push({ ...position, ease: 'linear' });
        ghosts.push(path);
        path = null;
      } else {
        throw new Error(`unknown ghost point type ${type}`);
      }
    }
    if (path) throw new Error('ghost without end at the end of the chart');
  }
  ghosts.sort((a, b) => a.points[0]!.time - b.points[0]!.time);
  const ghostCount = ghosts.reduce((sum, path) => sum + path.points.length, 0);

  const beatOf = new Map(events.map((event) => [event.at, event.beat]));
  for (const [key, types] of taps) {
    if (onHold.has(key)) continue;
    const at = key.split('|')[0]!;
    notes.push({
      ...place(key, timeOf(beatOf.get(at)!)),
      critical: types.has('2'),
      kind: (flicks.get(key) ?? 0) > 0 ? 'flick' : 'tap',
    });
  }
  notes.sort((a, b) => a.time - b.time || a.lane - b.lane);

  const counts: NoteCounts = {
    damage: head.DAMAGE_NOTE_COUNT,
    flick: head.FLICK_NOTE_COUNT,
    ghost: head.GHOST_NOTE_COUNT,
    holdEnd: head.LONG_END_NOTE_COUNT,
    holdFlickEnd: head.LONG_FLICK_END_NOTE_COUNT,
    holdRelay: head.LONG_RELAY_NOTE_COUNT,
    holdStart: head.LONG_START_NOTE_COUNT,
    holdTick: head.LONG_CONTINUE_NOTE_COUNT,
    tap: head.NORMAL_NOTE_COUNT,
  };
  for (const kind of [
    'tap',
    'flick',
    'holdStart',
    'holdEnd',
    'holdFlickEnd',
    'holdRelay',
  ] as const) {
    const found = notes.filter((note) => note.kind === kind).length;
    if (found !== counts[kind])
      throw new Error(
        `${head.MUSIC_ID}: ${found} ${kind} notes, header says ${counts[kind]}`,
      );
  }

  if (ghostCount !== counts.ghost)
    throw new Error(
      `${head.MUSIC_ID}: ${ghostCount} ghost points, header says ${counts.ghost}`,
    );

  const lastTime = notes.at(-1)?.time ?? 0;
  return {
    bpm: tempo.map(({ bpm, time }) => ({ bpm, time })),
    combo: head.FULL_COMBO_NOTE_COUNT,
    counts,
    ghosts,
    holds,
    level: head.SCORE_LEVEL,
    markers: events
      .filter((event) => /^0[BCD]$/.test(event.channel))
      .map((event) => ({
        channel: event.channel as ChartMarker['channel'],
        time: timeOf(event.beat),
        value: Number(event.value),
      }))
      .sort((a, b) => a.time - b.time),
    measures: starts
      .map((start) => timeOf(start.beat))
      .filter((time) => time <= lastTime),
    musicId: head.MUSIC_ID,
    notes,
    speed: events
      .filter((event) => event.channel === '0A')
      .map((event) => {
        const multiplier = speedIds.get(event.value);
        if (multiplier === undefined)
          throw new Error(`undefined speed ${event.value}`);
        return { multiplier, time: timeOf(event.beat) };
      })
      .sort((a, b) => a.time - b.time),
  };
}
