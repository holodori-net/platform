import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  defaultDisplay,
  moveSection,
  parseDisplay,
  shownSections,
} from '../app/composables/useCardDisplay.ts';

test('the defaults show every section, the skills from the special down', () => {
  assert.deepEqual(shownSections(defaultDisplay()), [
    'stats',
    'special',
    'active',
    'passive',
    'leader',
    'connect',
  ]);
});

test('the defaults show the skills at Lv.2 and the connect effect at both', () => {
  assert.deepEqual(defaultDisplay().levels, {
    active: [false, true],
    connect: [true, true],
    passive: [false, true],
    special: [false, true],
  });
});

test('a broken stored value falls back to the defaults', () => {
  assert.deepEqual(parseDisplay(null), defaultDisplay());
  assert.deepEqual(parseDisplay('x'), defaultDisplay());
  assert.deepEqual(
    parseDisplay({ levels: { active: [1, 2] }, on: { stats: 'yes' } }),
    defaultDisplay(),
  );
});

test('a stored order keeps known sections and appends missing ones', () => {
  const display = parseDisplay({ order: ['connect', 'nope', 'stats'] });
  assert.deepEqual(display.order, [
    'connect',
    'stats',
    'special',
    'active',
    'passive',
    'leader',
  ]);
});

test('a stored order equal to the former default follows the new default', () => {
  const display = parseDisplay({
    on: { passive: false },
    order: ['stats', 'passive', 'active', 'special', 'leader', 'connect'],
  });
  assert.deepEqual(display.order, defaultDisplay().order);
  assert.equal(display.on.passive, false);
});

test('a section with both levels off is not shown', () => {
  const display = defaultDisplay();
  display.levels.active = [false, false];
  assert.ok(!shownSections(display).includes('active'));
});

test('moveSection puts a section at an index, clamped', () => {
  const order = defaultDisplay().order;
  assert.deepEqual(moveSection(order, 'connect', 0).slice(0, 2), [
    'connect',
    'stats',
  ]);
  assert.equal(moveSection(order, 'stats', 99).at(-1), 'stats');
});
