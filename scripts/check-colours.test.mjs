import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkColours, findColours } from './check-colours.mjs';

const values = (text) => findColours(text).map((finding) => finding.value);

test('finds hex, rgb and hsl literals with their position', () => {
  const text = '.a {\n  color: #b7113a;\n  background: rgb(0 0 0 / 20%);\n}\n';
  assert.deepEqual(findColours(text), [
    { column: 10, line: 2, value: '#b7113a' },
    { column: 15, line: 3, value: 'rgb(0' },
  ]);
  assert.deepEqual(values("const c = { ghost: '#FF95C8', x: hsl(1 2% 3%) };"), [
    '#FF95C8',
    'hsl(1',
  ]);
});

test('ignores tokens, character references, ids and comments', () => {
  assert.deepEqual(
    values(
      [
        '<span>&#8203;</span><a href="#top">',
        '.a { color: var(--text-brand); }',
        '/* in light #fff4f4, in dark #44292f */',
        '<!-- #b7113a -->',
      ].join('\n'),
    ),
    [],
  );
});

test('a fixed-colour comment covers the rest of the rule', () => {
  const text = [
    '.a {',
    '  /* fixed-colour: drawn over the video */',
    '  background: #000000a6;',
    '  color: #fff;',
    '}',
    '.b {',
    '  color: #fff;',
    '}',
  ].join('\n');
  assert.deepEqual(findColours(text), [{ column: 10, line: 7, value: '#fff' }]);
});

test('a fixed-colour comment ends at a blank line or a closing tag', () => {
  const text = [
    '<!-- fixed-colour: game colours -->',
    '<rect fill="#4fd8d0" />',
    '</svg>',
    '<rect fill="#ffb347" />',
    '/* fixed-colour: data colours */',
    '--a: #ff7aa8;',
    '',
    '--b: #2f74c0;',
  ].join('\n');
  assert.deepEqual(values(text), ['#ffb347', '#2f74c0']);
});

test('a fixed-colour comment needs a reason', () => {
  assert.deepEqual(values('/* fixed-colour: */\n.a { color: #fff; }'), [
    '#fff',
  ]);
});

test('the website has no unmarked colour literals', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  assert.deepEqual(checkColours(root), []);
});
