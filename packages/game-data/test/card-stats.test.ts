import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calculateCardStats } from '../src/model/cards/stats.ts';

// Stats read off the in-game card detail screen, with the card's base value
// at that level, stat weights and total bloom stat bonus from master.
const shown = [
  {
    name: 'Lv.80, bloom 5, +10%',
    base: 23562,
    bonus: 100,
    weights: { performance: 268, sense: 302, technique: 430 },
    stats: { performance: 6947, sense: 7828, technique: 11146 },
    total: 25921,
  },
  {
    name: 'Lv.80, bloom 1, no stat bonus yet',
    base: 23562,
    bonus: 0,
    weights: { performance: 430, sense: 268, technique: 302 },
    stats: { performance: 10132, sense: 6315, technique: 7116 },
    total: 23563,
  },
  {
    name: 'Lv.80, bloom 0',
    base: 23710,
    bonus: 0,
    weights: { performance: 306, sense: 400, technique: 294 },
    stats: { performance: 7256, sense: 9484, technique: 6971 },
    total: 23711,
  },
  {
    name: 'Lv.1, bloom 2, +5%',
    base: 3418,
    bonus: 50,
    weights: { performance: 283, sense: 307, technique: 410 },
    stats: { performance: 1017, sense: 1103, technique: 1473 },
    total: 3593,
  },
];

for (const card of shown) {
  test(`card stats match the game: ${card.name}`, () => {
    const result = calculateCardStats(card.weights, card.base, card.bonus);
    assert.deepEqual(result.stats, card.stats);
    assert.equal(result.total, card.total);
  });
}
