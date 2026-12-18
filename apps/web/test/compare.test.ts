import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  clampGrowth,
  compareStats,
  differs,
  levelText,
  parseCompareIds,
  parseCompareNumbers,
  statCells,
} from '../app/utils/compare.ts';

test('compare ids keep their order and drop blanks and repeats', () => {
  assert.deepEqual(parseCompareIds('b, a,,b,c'), ['b', 'a', 'c']);
  assert.deepEqual(parseCompareIds(['a', 'b,a']), ['a', 'b']);
  assert.deepEqual(parseCompareIds(undefined), []);
  assert.deepEqual(parseCompareIds(''), []);
});

test('a number row measures every card against the highest', () => {
  assert.deepEqual(statCells([10909, 6947, 11380, 11380]), [
    { gap: 471, share: 96, top: false, value: 10909 },
    { gap: 4433, share: 61, top: false, value: 6947 },
    { gap: 0, share: 100, top: true, value: 11380 },
    { gap: 0, share: 100, top: true, value: 11380 },
  ]);
  assert.deepEqual(statCells([0]), [{ gap: 0, share: 0, top: true, value: 0 }]);
});

test('a skill gives the chosen level with the one before it', () => {
  const levels = [
    { level: 1, text: 'up 50%' },
    { level: 2, text: 'up 60%' },
  ];
  assert.deepEqual(levelText(levels, 1), {
    level: 1,
    previous: undefined,
    text: 'up 50%',
  });
  assert.deepEqual(levelText(levels, 2), {
    level: 2,
    previous: 'up 50%',
    text: 'up 60%',
  });
  assert.deepEqual(levelText(levels, 3), {
    level: 2,
    previous: 'up 50%',
    text: 'up 60%',
  });
  assert.equal(levelText([], 1), null);
  assert.equal(levelText(undefined, 1), null);
});

test('a row differs when any card shows something else', () => {
  assert.equal(differs([1, 1, 1]), false);
  assert.equal(differs(['a', 'b']), true);
  assert.equal(differs([null, undefined]), false);
  assert.equal(differs([{ x: 1 }, { x: 1 }]), false);
  assert.equal(differs([[{ x: 1 }], [{ x: 2 }]]), true);
  assert.equal(differs([5]), false);
});

test('per-card numbers follow the ids and drop what is not a number', () => {
  assert.deepEqual(parseCompareNumbers('80,60,80', 3), [80, 60, 80]);
  assert.deepEqual(parseCompareNumbers('80,,x,-1', 5), [
    80,
    null,
    null,
    null,
    null,
  ]);
  assert.deepEqual(parseCompareNumbers(undefined, 2), [null, null]);
  assert.deepEqual(parseCompareNumbers('5,1,5,4', 2), [5, 1]);
});

/** A small growth table: caps 40 and 80, stats +10% at bloom 1, skill Lv.2 at bloom 2. */
const growth = {
  levelLimits: [
    { levelLimit: 40, limitBreakCount: 0 },
    { levelLimit: 80, limitBreakCount: 1 },
  ],
  levels: Array.from({ length: 80 }, (_, index) => ({
    level: index + 1,
    parameterBaseValue: 1000 + index * 100,
  })),
  potentials: [
    { effectType: 4, upgradeCount: 1, value: 100 },
    { effectType: 1, upgradeCount: 2, value: 2 },
    { effectType: 5, upgradeCount: 3, value: 2 },
  ],
  weightsPermil: { performance: 1500, sense: 1000, technique: 1000 },
};

test('a card defaults to its highest level and bloom 5, within its range', () => {
  assert.deepEqual(clampGrowth(growth, { bloom: null, level: null }), {
    bloom: 5,
    level: 80,
  });
  assert.deepEqual(clampGrowth(growth, { bloom: 9, level: 120 }), {
    bloom: 5,
    level: 80,
  });
  assert.deepEqual(clampGrowth(growth, { bloom: 0, level: 0 }), {
    bloom: 0,
    level: 1,
  });
});

test('stats and skill levels follow the level and bloom', () => {
  const low = compareStats(growth, { bloom: 0, level: 1 });
  assert.deepEqual(low.stats, {
    performance: 1500,
    sense: 1000,
    technique: 1000,
  });
  assert.equal(low.skillLevels.activeSkill, 1);
  const bloomed = compareStats(growth, { bloom: 1, level: 1 });
  assert.equal(bloomed.stats.performance, 1650);
  const top = compareStats(growth, { bloom: 5, level: 80 });
  assert.equal(top.stats.technique, Math.ceil(8.9 * 1000 * 1.1));
  assert.equal(top.skillLevels.activeSkill, 2);
  assert.equal(top.skillLevels.connectEffect, 2);
  assert.equal(top.skillLevels.passiveSkill, 1);
});
