import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutProblems } from './checks.mjs';

/**
 * @param {string} name
 * @param {number} top
 * @param {number} bottom
 * @param {number} [left]
 * @param {number} [right]
 */
const named = (name, top, bottom, left = 0, right = 100) => ({
  box: { bottom, left, right, top },
  name,
});

const base = {
  blocks: [],
  scrollWidth: 390,
  stacked: true,
  targets: [],
  viewportWidth: 390,
};

test('a page that follows every rule has no problems', () => {
  assert.deepEqual(
    layoutProblems({
      ...base,
      blocks: [named('title', 100, 160), named('toolbar', 180, 280)],
      targets: [named('a', 0, 40, 0, 40), named('b', 0, 40, 48, 88)],
    }),
    [],
  );
});

test('a page without .page-stack is a problem', () => {
  assert.deepEqual(layoutProblems({ ...base, stacked: false }), [
    'the page does not lay out its blocks with .page-stack',
  ]);
});

test('sideways scrolling is a problem', () => {
  assert.deepEqual(layoutProblems({ ...base, scrollWidth: 420 }), [
    'scrolls sideways: content is 420px wide in a 390px viewport',
  ]);
});

test('blocks are compared in page order, whatever order they were measured in', () => {
  assert.deepEqual(
    layoutProblems({
      ...base,
      blocks: [named('grid', 170, 400), named('title', 100, 163)],
    }),
    ['title and grid are 7px apart (at least 16px)'],
  );
});

test('overlapping blocks are reported with the overlap', () => {
  assert.deepEqual(
    layoutProblems({
      ...base,
      blocks: [named('title', 100, 165), named('search', 160, 210)],
    }),
    ['title and search overlap by 5px'],
  );
});

test('small and overlapping tap targets are problems; touching ones are not', () => {
  assert.deepEqual(
    layoutProblems({
      ...base,
      targets: [
        named('a', 0, 40, 0, 40),
        named('b', 0, 40, 40, 80),
        named('c', 10, 30, 70, 110),
        named('d', 100, 120, 0, 40),
      ],
    }),
    [
      'b and c overlap',
      'c is 40×20px (tap targets need 24×24px)',
      'd is 40×20px (tap targets need 24×24px)',
    ],
  );
});
