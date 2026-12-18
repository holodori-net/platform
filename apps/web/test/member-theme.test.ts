import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  headerColors,
  memberThemeRule,
  siteHeaderColors,
} from '../app/utils/member-theme.ts';

const css = `/* themes */
[data-theme='chr-00017-light'] {
  --canvas: #fdfaf1;
  --shadow-1: 0 1px 2px #2a161a14, 0 2px 8px #2a161a0f;
}
[data-theme='chr-00017-dark'] {
  --canvas: #100e08;
}
`;

test('memberThemeRule returns the named theme as a rule on html', () => {
  assert.equal(
    memberThemeRule(css, 'chr-00017-light'),
    "html[data-theme='chr-00017-light']{--canvas: #fdfaf1;--shadow-1: 0 1px 2px #2a161a14, 0 2px 8px #2a161a0f;}",
  );
  assert.equal(
    memberThemeRule(css, 'chr-00017-dark'),
    "html[data-theme='chr-00017-dark']{--canvas: #100e08;}",
  );
});

test('memberThemeRule returns null for a theme the stylesheet lacks', () => {
  assert.equal(memberThemeRule(css, 'chr-00001-light'), null);
  assert.equal(memberThemeRule('', 'chr-00017-light'), null);
});

test('memberThemeRule drops anything that is not a custom property', () => {
  const rule = memberThemeRule(
    "[data-theme='x-light'] {\n  --canvas: #fff;\n  color: red;\n  --bad: </style>;\n}",
    'x-light',
  );
  assert.equal(rule, "html[data-theme='x-light']{--canvas: #fff;}");
});

test('headerColors reads each variant and falls back to the site', () => {
  assert.deepEqual(headerColors(null), siteHeaderColors);
  assert.deepEqual(
    headerColors(
      "html[data-theme='chr-1-light']{--canvas: #fff;--header: #f9f0d6;}" +
        "html[data-theme='chr-1-dark']{--canvas: #000;}",
    ),
    { dark: siteHeaderColors.dark, light: '#f9f0d6' },
  );
});
