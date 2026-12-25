import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ellipsize, parseShadows } from '../app/utils/og-canvas.ts';

test('shadows are read as the browser computes them', () => {
  assert.deepEqual(parseShadows('none'), []);
  assert.deepEqual(
    parseShadows(
      'rgb(255, 255, 255) 0px 0px 0px 4px, rgba(0, 0, 0, 0.4) 0px 4.5px 16px 0px',
    ),
    [
      { blur: 0, color: 'rgb(255, 255, 255)', spread: 4, x: 0, y: 0 },
      { blur: 16, color: 'rgba(0, 0, 0, 0.4)', spread: 0, x: 0, y: 4.5 },
    ],
  );
  assert.throws(() => parseShadows('rgb(0, 0, 0) 0px 0px 2px 0px inset'));
});

test('a text too long for its line ends with an ellipsis', () => {
  const widthOf = (text: string) => [...text].length * 10;
  assert.equal(ellipsize('abcde', 50, widthOf), 'abcde');
  assert.equal(ellipsize('abcdef', 50, widthOf), 'abcd…');
  assert.equal(ellipsize('ab def', 40, widthOf), 'ab…');
  assert.equal(ellipsize('𠮷𠮷𠮷', 20, widthOf), '𠮷…');
});
