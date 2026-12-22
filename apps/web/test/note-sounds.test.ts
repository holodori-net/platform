import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chartModel } from '../app/utils/chart-layout.ts';
import {
  firstEventAt,
  isSeek,
  loopSpans,
  noteSoundPlan,
  startDelay,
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

test('hold loops: overlapping holds of a kind share one span', () => {
  const hold = (start: number, end: number, gold = false) => ({
    end,
    gold,
    start,
  });
  const holds = [
    hold(1800, 3500),
    hold(1000, 2000),
    hold(4000, 4500),
    hold(1200, 1400, true),
  ];
  assert.deepEqual(loopSpans(holds, false), [
    { end: 3500, start: 1000 },
    { end: 4500, start: 4000 },
  ]);
  assert.deepEqual(loopSpans(holds, true), [{ end: 1400, start: 1200 }]);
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

test('small steps back of the smoothed clock are not seeks', () => {
  assert.equal(isSeek(-1, 0, 1), true);
  // The audio time arrives in steps, so the smoothed time can fall back a
  // little: the sounds already playing must go on.
  assert.equal(isSeek(10_050, 10_020, 1), false);
  assert.equal(isSeek(10_050, 9_700, 1), false);
  assert.equal(isSeek(10_000, 10_016, 1), false);
  // Real seeks, back or forward.
  assert.equal(isSeek(10_000, 9_500, 1), true);
  assert.equal(isSeek(10_000, 10_500, 1), true);
  // Faster playback moves further between frames.
  assert.equal(isSeek(10_000, 10_700, 2), false);
});

test('sounds start early by the output delay, never in the past', () => {
  // 200 ms ahead at full speed, 40 ms of output delay: start in 160 ms.
  assert.equal(startDelay(10_200, 10_000, 1, 0.04), 0.16);
  // At a quarter speed 200 ms of song is 800 ms of real time.
  assert.equal(startDelay(10_200, 10_000, 0.25, 0.15), 0.65);
  // Already due once the delay is counted: at once.
  assert.equal(startDelay(10_020, 10_000, 1, 0.15), 0);
  assert.equal(startDelay(10_200, 10_000, 1, 0), 0.2);
});
