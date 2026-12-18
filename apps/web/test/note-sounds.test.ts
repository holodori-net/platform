import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chartModel } from '../app/utils/chart-layout.ts';
import {
  firstEventAt,
  loopsAt,
  noteSoundPlan,
} from '../app/utils/note-sounds.ts';

const model = chartModel({
  bpm: [[0, 120]],
  holds: [
    [
      [1000, 2, 2],
      [1500, 4, 2],
      [2000, 6, 2],
    ],
    [
      [1800, 0, 3],
      [3500, 0, 3],
    ],
  ],
  lanes: 12,
  markers: [],
  measures: [0, 2000],
  notes: [
    // tap, gold tap, flick and a tap at the flick's time
    [500, 0, 2, 0],
    [600, 0, 2, 0, 1],
    [700, 4, 3, 1],
    [700, 0, 2, 0],
    // gold hold: start, relay, end
    [1000, 2, 2, 2, 1],
    [1500, 4, 2, 5],
    [2000, 6, 2, 3],
    // plain hold ending with a flick
    [1800, 0, 3, 2],
    [3500, 0, 3, 4],
  ],
  speed: [],
  ticks: [2500],
  version: 4,
});

test('every note gets its PERFECT hit sounds, once per time', () => {
  const { events } = noteSoundPlan(model);
  assert.deepEqual(events, [
    { sounds: ['note-perfect'], time: 500 },
    { sounds: ['critical', 'note-perfect'], time: 600 },
    { sounds: ['flick', 'note-perfect'], time: 700 },
    { sounds: ['critical', 'note-perfect'], time: 1000 },
    { sounds: ['middle'], time: 1500 },
    { sounds: ['note-perfect'], time: 1800 },
    { sounds: ['critical', 'note-perfect'], time: 2000 },
    { sounds: ['middle'], time: 2500 },
    { sounds: ['flick', 'note-perfect'], time: 3500 },
  ]);
  assert.equal(firstEventAt(events, 0), 0);
  assert.equal(firstEventAt(events, 1000), 3);
  assert.equal(firstEventAt(events, 1001), 4);
  assert.equal(firstEventAt(events, 9000), events.length);
});

test('hold loops run while a hold of their kind is held', () => {
  const { holds } = noteSoundPlan(model);
  assert.deepEqual(loopsAt(holds, 900), { gold: false, normal: false });
  assert.deepEqual(loopsAt(holds, 1200), { gold: true, normal: false });
  assert.deepEqual(loopsAt(holds, 1900), { gold: true, normal: true });
  assert.deepEqual(loopsAt(holds, 2000), { gold: false, normal: true });
  assert.deepEqual(loopsAt(holds, 3500), { gold: false, normal: false });
});

test('a preview from before ticks plays no extra relay sounds', () => {
  const old = chartModel({
    bpm: [],
    holds: [],
    lanes: 12,
    markers: [],
    measures: [],
    notes: [[500, 0, 2, 0]],
    speed: [],
    version: 3,
  });
  assert.deepEqual(noteSoundPlan(old).events, [
    { sounds: ['note-perfect'], time: 500 },
  ]);
});
