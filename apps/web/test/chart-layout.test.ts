import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chartImageFileName } from '../app/utils/chart-image.ts';
import {
  chartAt,
  chartColumns,
  chartModel,
  chartPresence,
  type ChartPreviewData,
  columnAt,
  columnSvg,
  formatChartTenths,
  formatSpeed,
  parseChartShow,
  showAll,
  speedRunLabel,
  timeAtY,
  yAt,
} from '../app/utils/chart-layout.ts';

const preview = (extra: Partial<ChartPreviewData> = {}): ChartPreviewData => ({
  bpm: [
    [0, 120],
    [8000, 240],
  ],
  holds: [
    [
      [1000, 2, 2],
      [1500, 4, 2, 1],
      [2000, 6, 2],
    ],
    [
      [3000, 0, 3],
      [3500, 0, 3],
    ],
  ],
  lanes: 12,
  markers: [
    [500, '0B', 1],
    [4000, '0C', 1],
    [6000, '0C', 2],
    [7000, '0D', 1],
    [9000, '0D', 2],
  ],
  measures: [0, 2000, 4000, 6000, 8000, 9000, 10_000, 11_000],
  notes: [
    [500, 0, 2, 0],
    [700, 4, 3, 1],
    [1000, 2, 2, 2, 1],
    [1500, 4, 2, 5],
    [2000, 6, 2, 3],
    [3000, 0, 3, 2],
    [3500, 0, 3, 4],
    [12_000, 10, 2, 0, 1],
  ],
  speed: [],
  version: 3,
  ...extra,
});

test('the model decodes notes, gold holds, fevers and skills', () => {
  const model = chartModel(preview());
  assert.equal(model.lastNote, 12_000);
  assert.deepEqual(
    model.holds.map((hold) => hold.gold),
    [true, false],
  );
  // The relay and end of the gold hold are drawn gold too.
  assert.deepEqual(
    model.notes.filter((note) => note.goldHold).map((note) => note.kind),
    ['holdStart', 'holdRelay', 'holdEnd'],
  );
  assert.deepEqual(model.fevers, [
    { end: 6000, kind: 'feverCharge', start: 4000 },
    { end: 9000, kind: 'fever', start: 7000 },
  ]);
  assert.deepEqual(model.skills, [{ number: 1, time: 500 }]);
  // 4 beats at 120 then 2 at 240 per measure... measure 8000→9000 holds 4 beats.
  assert.deepEqual(
    model.signatures.map((item) => item.text),
    [],
  );
});

test('time signatures come from the beats between measure lines', () => {
  const model = chartModel(
    preview({ bpm: [[0, 120]], measures: [0, 2000, 3000, 5000] }),
  );
  assert.deepEqual(
    model.signatures.map(({ text, time }) => [text, time]),
    [
      ['2/4', 2000],
      ['4/4', 3000],
    ],
  );
});

test('speed spans, runs and stops', () => {
  const model = chartModel(
    preview({
      speed: [
        [1000, 0.5],
        [1200, 0.25],
        [1400, 0],
        [5000, 1],
      ],
    }),
  );
  assert.equal(model.speedChanges, 4);
  assert.deepEqual(
    model.speed.map((span) => [span.start, span.multiplier]),
    [
      [0, 1],
      [1000, 0.5],
      [1200, 0.25],
      [1400, 0],
      [5000, 1],
    ],
  );
  const speedTags = model.tags.filter((tag) => tag.kind === 'speed');
  assert.deepEqual(
    speedTags.map((tag) => [tag.text, tag.range]),
    [
      ['×0.5→停', [1000, 1400]],
      ['×1', null],
    ],
  );
  assert.deepEqual(chartAt(model, 1300), { bpm: 120, measure: 1, speed: 0.25 });
  assert.equal(chartAt(model, 8500).bpm, 240);
  assert.equal(chartAt(model, 8500).measure, 5);
});

test('speed labels', () => {
  assert.equal(formatSpeed(0), '停');
  assert.equal(formatSpeed(1), '×1');
  assert.equal(formatSpeed(0.6), '×0.6');
  assert.equal(formatSpeed(0.02), '×0.02');
  assert.equal(speedRunLabel([0.5, 2, 0.5, 2]), '×0.5⇄×2');
  assert.equal(speedRunLabel([1.2, 1.5, 2, 4, 1]), '×1.2→×4');
  assert.equal(speedRunLabel([2, 0.5, 3, 1]), '×0.5～×3');
});

test('times to the tenth, rounded down', () => {
  assert.equal(formatChartTenths(77_950), '1:17.9');
  assert.equal(formatChartTenths(29_500), '0:29.5');
  assert.equal(formatChartTenths(0), '0:00.0');
});

test('y and time are inverse within a column', () => {
  const first = { end: 10_000, height: 650, start: 0 };
  const second = { end: 20_000, height: 650, start: 10_000 };
  assert.equal(yAt(first, 0), 650);
  assert.equal(yAt(first, 10_000), 0);
  assert.equal(yAt(second, 15_000), 325);
  assert.equal(timeAtY(second, 325), 15_000);
});

test('columns: widths, measure labels and tags follow the toggles', () => {
  const model = chartModel(preview());
  const all = chartColumns(model, showAll());
  assert.equal(all.length, 2);
  // SP1 is a tag in the first column: one tag lane.
  assert.equal(all[0]!.lanes, 1);
  assert.equal(all[0]!.width, 28 + 100 + 16 + 1);
  // BPM 240 at 8000 is a tag too.
  assert.deepEqual(
    all[0]!.tags.map((tag) => tag.text),
    ['SP1', '240'],
  );
  const bare = chartColumns(model, {
    ...showAll(),
    bpm: false,
    skill: false,
  });
  assert.equal(bare[0]!.lanes, 0);
  assert.equal(bare[0]!.width, 28 + 96 + 20);
  assert.deepEqual(
    all[0]!.measureLabels.map((label) => label.number),
    [1, 2, 3, 4, 5, 6],
  );
});

test('a column draws its notes unless toggled off', () => {
  const model = chartModel(preview());
  const options = {
    labelColor: '#6a6161',
    trackBorder: null,
    trackFill: '#1f1a1c',
  };
  const clock = (ms: number) => String(ms);
  const show = showAll();
  const [first] = chartColumns(model, show);
  const svg = columnSvg(model, first!, show, options, clock);
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="145"/);
  assert.match(svg, /#ffc533/);
  assert.match(svg, /#ffb347/);
  const off = { ...show, feverCharge: false, gold: false };
  const plain = columnSvg(model, first!, off, options, clock);
  assert.doesNotMatch(plain, /#ffc533/);
  assert.doesNotMatch(plain, /#ffb347/);
});

test('stored toggles keep unknown and missing ones on', () => {
  assert.deepEqual(parseChartShow(null), showAll());
  const parsed = parseChartShow({ ghost: false, nonsense: false, tap: 'no' });
  assert.equal(parsed.ghost, false);
  assert.equal(parsed.tap, true);
  assert.equal('nonsense' in parsed, false);
});

test('the saved file name', () => {
  assert.equal(
    chartImageFileName('Renai Circulation', 'expert'),
    'Renai Circulation_EXPERT.png',
  );
  assert.equal(
    chartImageFileName('Who? / What: "A"*', 'hard'),
    'Who_ _ What_ _A___HARD.png',
  );
  assert.equal(chartImageFileName('...', 'easy'), 'chart_EASY.png');
});

test('only toggles with something in the chart are present', () => {
  const full = chartPresence(
    chartModel(
      preview({
        ghosts: [{ color: '#ff95c8ff', points: [[100, 0, 2]] }],
        // 3000 is a 2/4 measure.
        measures: [0, 2000, 3000, 4000, 6000, 8000, 9000, 10_000],
        speed: [
          [1000, 0.05],
          [1500, 0],
          [2000, 1],
        ],
      }),
    ),
  );
  assert.deepEqual(full, showAll());

  const plain = chartPresence(
    chartModel(
      preview({
        bpm: [[0, 120]],
        holds: [],
        markers: [],
        measures: [0, 2000, 4000, 6000],
        notes: [
          [500, 0, 2, 0],
          [1000, 4, 2, 0],
        ],
      }),
    ),
  );
  assert.deepEqual(
    Object.entries(plain)
      .filter(([, on]) => on)
      .map(([key]) => key),
    ['tap'],
  );
});

test('stretched columns: taller, with the same times and widths', () => {
  const model = chartModel(preview());
  const usual = chartColumns(model, showAll());
  const tall = chartColumns(model, showAll(), 1300);
  assert.deepEqual(
    tall.map(({ end, start }) => [start, end]),
    usual.map(({ end, start }) => [start, end]),
  );
  assert.equal(yAt(tall[0]!, 5000), 650);
  assert.equal(timeAtY(tall[1]!, 650), 15_000);
  const options = {
    labelColor: '#6a6161',
    trackBorder: null,
    trackFill: '#1f1a1c',
  };
  assert.match(
    columnSvg(model, tall[0]!, showAll(), options, String),
    /height="1320"/,
  );
  assert.equal(columnAt(tall, 10_000), 1);
  assert.equal(columnAt(tall, 9_999_999), tall.length - 1);
});
