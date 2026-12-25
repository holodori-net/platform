import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chartPreview } from '../src/charts/preview.ts';
import {
  averageComboBonus,
  chartScoring,
  comboBonus,
  scoreEfficiency,
  songCoefficient,
  weightedCounts,
} from '../src/charts/scoring.ts';
import { chartStats } from '../src/charts/stats.ts';
import { expandSlots, parseSus } from '../src/charts/sus.ts';

/** A two-measure chart with every note kind the game's charts use. */
const chart = (normal = 2) =>
  [
    '#MUSIC_ID m9999',
    '#SCORE_LEVEL 12',
    '#FULL_COMBO_NOTE_COUNT 10',
    `#NORMAL_NOTE_COUNT ${normal}`,
    '#FLICK_NOTE_COUNT 1',
    '#LONG_START_NOTE_COUNT 1',
    '#LONG_END_NOTE_COUNT 0',
    '#LONG_FLICK_END_NOTE_COUNT 1',
    '#LONG_RELAY_NOTE_COUNT 2',
    '#LONG_CONTINUE_NOTE_COUNT 3',
    '#DAMAGE_NOTE_COUNT 0',
    '#GHOST_NOTE_COUNT 3',
    '#REQUEST "ticks_per_beat" 0',
    '#BPM01:120',
    '#BPM02:240',
    '#NMS01:0.5',
    '#COLOR0001:ff95c8FF',
    '#00002:4',
    '#00008:01',
    '#00108:02',
    '#0000B:01',
    // Tap, lane 0, 4 wide, at 0 s.
    '#00012:14',
    // Gold tap at beat 3 (1.5 s), written with a run of empty slots.
    '#00016:0x0322',
    // Flick at beat 2 (1 s): a tap and a direction 1 at the same place.
    '#0001a:0x0112',
    '#0005a:0x0112',
    // Hold on slot 0: start (gold), bend, relay, end with a flick.
    '#001320:13533323',
    '#00112:23',
    '#00152:63000013',
    // An attached relay at beat 2.5: a tap of type 3 on the same spot, at a
    // placeholder lane (7) that must not bend the hold.
    '#001390:0000000000330000',
    '#00119:0000000000330000',
    // Scroll speed ×0.5 at beat 2 of measure 1.
    '#0010A:0001',
    // A ghost guide line on guide slot 0, colour 0001: start (eased in by
    // the type 7 at the same place), relay, end. Counted in the header, not
    // a note.
    '#0016200001:13332300',
    '#0016200001:73000000',
    '',
  ].join('\r\n');

test('runs of empty slots are base-62 counts', () => {
  assert.equal(expandSlots('0x0313'), '00000013');
  assert.equal(expandSlots('0xuW').length, 1918 * 2);
  assert.equal(expandSlots('1213'), '1213');
});

test('a chart is parsed into timed notes, holds and markers', () => {
  const parsed = parseSus(chart());
  assert.equal(parsed.musicId, 'm9999');
  assert.equal(parsed.level, 12);
  assert.equal(parsed.combo, 10);
  assert.deepEqual(parsed.bpm, [
    { bpm: 120, time: 0 },
    { bpm: 240, time: 2 },
  ]);
  assert.deepEqual(parsed.speed, [{ multiplier: 0.5, time: 2.5 }]);
  assert.deepEqual(parsed.markers, [{ channel: '0B', time: 0, value: 1 }]);
  assert.deepEqual(parsed.measures, [0, 2]);
  assert.deepEqual(
    parsed.notes.map(({ critical, kind, lane, time, width }) => [
      time,
      kind,
      lane,
      width,
      critical,
    ]),
    [
      [0, 'tap', 0, 4, false],
      [1, 'flick', 8, 2, false],
      [1.5, 'tap', 4, 2, true],
      [2, 'holdStart', 0, 3, true],
      [2.5, 'holdRelay', 0, 3, false],
      [2.625, 'holdRelay', 7, 3, false],
      [2.75, 'holdFlickEnd', 0, 3, false],
    ],
  );
  assert.deepEqual(
    parsed.notes.filter((note) => note.attached).map((note) => note.time),
    [2.625],
  );
  assert.deepEqual(
    parsed.holds.map((path) =>
      path.map((point) => [point.time, point.kind, point.ease]),
    ),
    [
      [
        [2, 'start', 'out'],
        [2.25, 'bend', 'linear'],
        [2.5, 'relay', 'linear'],
        [2.625, 'tick', 'linear'],
        [2.75, 'end', 'linear'],
      ],
    ],
  );
  assert.deepEqual(parsed.ghosts, [
    {
      color: '#FF95C8FF',
      points: [
        { ease: 'in', lane: 0, time: 2, width: 3 },
        { ease: 'linear', lane: 0, time: 2.25, width: 3 },
        { ease: 'linear', lane: 0, time: 2.5, width: 3 },
      ],
    },
  ]);
});

test('format 4 places notes by half lanes', () => {
  /** The same chart as format 4 writes it: positions and widths doubled. */
  const double = (digit: string, base: number) =>
    ((parseInt(digit, 36) - base) * 2 + base).toString(36);
  const converted = chart()
    .split('\r\n')
    .map((line) =>
      line.replace(
        /^#(\d{3})([1356])(\w)(\w*):(.*)$/,
        (_, measure, kind, lane, rest, data) =>
          `#${measure}${kind}${double(lane, 2)}${rest}:${expandSlots(
            data,
          ).replace(/(.)(.)/g, (slot: string, type: string, width: string) =>
            slot === '00' ? slot : type + double(width, 0),
          )}`,
      ),
    );
  const text = ['#VISION_SUS_FORMAT_VERSION 4.0.0', ...converted].join('\r\n');
  assert.deepEqual(parseSus(text), parseSus(chart()));

  // The flick (lane 8, 2 wide) half a lane to the right, over a layer block
  // and the hold attributes the format adds.
  const half = text
    .replaceAll(/^#000([15])i:/gm, '#000$1j:')
    .replace(
      '#00012:',
      [
        '#VISION_LAYER_BEGIN 2 "基本レイヤー（デフォルト）"',
        '#VISION_LONG_NOTE_ATTRIBUTES 0 1 1/4 2 6 2 0 0 1',
        '#00012:',
      ].join('\r\n'),
    );
  assert.equal(
    parseSus(half).notes.find((note) => note.kind === 'flick')?.lane,
    8.5,
  );

  // The same digits are out of the grid in the earlier formats.
  assert.throws(() => parseSus(converted.join('\r\n')), /bad (lane|width)/);
});

test('a ghost guide line without an end is rejected', () => {
  const open = chart()
    .replace('#GHOST_NOTE_COUNT 3', '#GHOST_NOTE_COUNT 2')
    .replace('#0016200001:13332300', '#0016200001:13330000');
  assert.throws(() => parseSus(open), /ghost without end/);
});

test('a chart whose notes disagree with its header is rejected', () => {
  assert.throws(() => parseSus(chart(3)), /2 tap notes, header says 3/);
});

test('stats give note density and a BPM summary of the played part', () => {
  const stats = chartStats(parseSus(chart()));
  assert.equal(stats.hitNotes, 7);
  assert.equal(stats.firstNote, 0);
  assert.equal(stats.lastNote, 2.75);
  assert.equal(stats.averageNps, 2.55);
  // 1, 1.5, 2, 2.5, 2.625 and 2.75 s fall in one 2-second window.
  assert.equal(stats.peakNps, 3);
  assert.equal(stats.criticalNotes, 2);
  assert.equal(stats.scrollChanges, 1);
  assert.equal(stats.counts.ghost, 3);
  // The 240 BPM part lasts 0.75 s before the last note: too short to count.
  assert.deepEqual(stats.bpm, {
    main: 120,
    max: 120,
    min: 120,
    segments: [{ bpm: 120, end: 2, start: 0 }],
    variable: false,
  });
});

test('the preview packs notes and holds as numbers, attached relays as ticks', () => {
  const preview = chartPreview(parseSus(chart()));
  assert.equal(preview.version, 4);
  assert.deepEqual(preview.notes, [
    [0, 0, 4, 0],
    [1000, 8, 2, 1],
    [1500, 4, 2, 0, 1],
    [2000, 0, 3, 2, 1],
    [2500, 0, 3, 5],
    [2750, 0, 3, 4],
  ]);
  assert.deepEqual(preview.holds, [
    [
      [2000, 0, 3, 2],
      [2250, 0, 3],
      [2500, 0, 3],
      [2750, 0, 3],
    ],
  ]);
  assert.deepEqual(preview.bpm, [
    [0, 120],
    [2000, 240],
  ]);
  assert.deepEqual(preview.speed, [[2500, 0.5]]);
  assert.deepEqual(preview.ticks, [2625]);
  assert.deepEqual(preview.ghosts, [
    {
      color: '#FF95C8FF',
      points: [
        [2000, 0, 3, 1],
        [2250, 0, 3],
        [2500, 0, 3],
      ],
    },
  ]);
});

test('scoring lists every combo event, ticks spread over the holds', () => {
  const scoring = chartScoring(parseSus(chart()));
  // 7 hit notes and the header's 3 ticks, inside the 0.75 s hold.
  assert.deepEqual(
    scoring.times,
    [0, 1000, 1500, 2000, 2188, 2375, 2500, 2563, 2625, 2750],
  );
  assert.equal(scoring.classes, 'tfttrrrrrt');
  assert.deepEqual(scoring.skills, [0, null, null, null, null]);
  assert.equal(scoring.fever, null);
  const all = weightedCounts(scoring);
  assert.deepEqual(all.counts, { f: 1, r: 5, t: 4 });
  assert.equal(all.weighted, 4 + 1.05 + 0.5);
  assert.deepEqual(weightedCounts(scoring, 1000, 2000).counts, {
    f: 1,
    r: 0,
    t: 1,
  });
});

test('score figures follow the game coefficients and combo bonus', () => {
  assert.equal(comboBonus(99), 0);
  assert.equal(comboBonus(100), 0.01);
  assert.equal(comboBonus(2500), 0.1);
  // m0206 EXPERT: level 24, 6 permil.
  assert.equal(songCoefficient(6, 24).toFixed(3), '1.114');
  assert.equal(songCoefficient(5, 1), 0.98);
  const scoring = chartScoring(parseSus(chart()));
  assert.equal(averageComboBonus(scoring), 0);
  // One skill window covers the whole chart: +100 %.
  assert.deepEqual(scoreEfficiency(scoring, { chart: 1, song: 1 }), {
    comboBonus: 0,
    feverShare: null,
    multiplier: 1,
    score: 460_000,
    skillShare: 1,
  });
  const long = {
    classes: 't'.repeat(250),
    fever: [0, 1000] as [number, number],
    feverCharge: null,
    skills: [null, null, null, null, null],
    times: Array.from({ length: 250 }, (_, index) => index * 10),
  };
  // Combo 100–199 get +1 %, 200–250 +2 %.
  assert.equal(
    averageComboBonus(long).toFixed(6),
    ((100 * 0.01 + 51 * 0.02) / 250).toFixed(6),
  );
  assert.equal(scoreEfficiency(long, { chart: 1, song: 1 }).feverShare, 0.4);
});
