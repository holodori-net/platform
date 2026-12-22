import assert from 'node:assert/strict';
import { test } from 'node:test';

import { charmCount, pickCharms } from '../app/utils/home-charms.ts';

const all = Array.from({ length: 54 }, (_, index) => `motif-${index}`);

test('the introduction gets six different charms out of all of them', () => {
  for (const random of [() => 0, () => 0.5, () => 0.999_999, Math.random]) {
    const picked = pickCharms(all, charmCount, random);
    assert.equal(picked.length, 6);
    assert.equal(new Set(picked).size, 6);
    assert.ok(picked.every((path) => all.includes(path)));
  }
});

test('every charm can be drawn, the first and the last included', () => {
  assert.equal(pickCharms(all, 1, () => 0)[0], 'motif-0');
  assert.equal(pickCharms(all, 1, () => 0.999_999)[0], 'motif-53');
});

test('a short or repeating list gives each charm once', () => {
  assert.deepEqual(pickCharms(['a', 'b', 'a']).sort(), ['a', 'b']);
  assert.deepEqual(pickCharms([]), []);
});
