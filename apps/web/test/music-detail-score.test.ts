import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  chartEfficiency,
  comboSegments,
  formatSeconds,
  formatTenths,
  parsePower,
  tally,
} from '../app/utils/music-detail-score.ts';

const scoring = {
  classes: 'ttfrtt',
  fever: [1000, 3000] as [number, number],
  feverCharge: [0, 1000] as [number, number],
  skills: [0, 2500, null, null, null],
  times: [0, 500, 1000, 1500, 2500, 3500],
};

test('tally weighs taps 1, flicks 1.05 and relays 0.1', () => {
  const all = tally(scoring);
  assert.deepEqual([all.t, all.f, all.r], [4, 1, 1]);
  assert.ok(Math.abs(all.weighted - 5.15) < 1e-9);
  const part = tally(scoring, 1000, 2000);
  assert.deepEqual([part.t, part.f, part.r], [0, 1, 1]);
  assert.ok(Math.abs(part.weighted - 1.15) < 1e-9);
});

test('chartEfficiency follows the entered power and skill lengths', () => {
  const figures = chartEfficiency(
    scoring,
    { chart: 1, song: 1.1 },
    { length: 4, power: 100_000, skillSeconds: [1, 2, 10, 10, 10] },
  );
  assert.equal(figures.base, 253_000);
  // SP1 0–1 s holds two taps, SP2 2.5–4.5 s two taps.
  assert.deepEqual(
    figures.skills.map((skill) => [skill.index, skill.counts.weighted]),
    [
      [1, 2],
      [2, 2],
    ],
  );
  assert.ok(Math.abs(figures.skillShare - 4 / 5.15) < 1e-9);
  assert.ok(Math.abs(figures.fever!.share - (1.15 + 1) / 5.15) < 1e-9);
  assert.deepEqual(
    figures.perSecond.map((value) => Math.round(value * 100) / 100),
    [2, 1.15, 1, 1],
  );
});

test('comboSegments splits by 100 combo and caps at 1000', () => {
  const classes = 't'.repeat(1050);
  const segments = comboSegments({ classes });
  assert.equal(segments.length, 11);
  assert.deepEqual(
    segments.map((segment) => [segment.from, segment.to, segment.bonus]),
    [
      [1, 99, 0],
      [100, 199, 0.01],
      [200, 299, 0.02],
      [300, 399, 0.03],
      [400, 499, 0.04],
      [500, 599, 0.05],
      [600, 699, 0.06],
      [700, 799, 0.07],
      [800, 899, 0.08],
      [900, 999, 0.09],
      [1000, 1050, 0.1],
    ],
  );
  const sum = segments.reduce((total, item) => total + item.share, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test('parsePower keeps digits only', () => {
  assert.equal(parsePower('100,000'), 100_000);
  assert.equal(parsePower(' 250 000 '), 250_000);
  assert.equal(parsePower('12a'), null);
  assert.equal(parsePower('0'), null);
  assert.equal(parsePower('99999999'), null);
});

test('times read as m:ss.s and m:ss', () => {
  assert.equal(formatTenths(38_700), '0:38.7');
  assert.equal(formatTenths(77_960), '1:18.0');
  assert.equal(formatSeconds(36_000), '0:36');
  assert.equal(formatSeconds(116_999), '1:56');
});
