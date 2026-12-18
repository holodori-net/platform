import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  contrastRatio,
  generateThemeTokens,
  hexToOklch,
  oklchToHex,
  renderThemeCss,
  themeTokenNames,
} from '../src/theme-tokens.ts';

/** The hand-checked themes of the design system, and the colours they came from. */
const reference = readFileSync(
  new URL('../../ui/styles/tokens.css', import.meta.url),
  'utf8',
);
const samples = {
  korone: ['#FFCD28', '#FF637C', '#4BBED1', '#FFBB00'],
  kronii: ['#2221AA', '#DCB33E', '#8BD2F8', '#29297C'],
  miko: ['#FF909E', '#DD3654', '#FFD64F', '#FF5B70'],
  noel: ['#A5B5B7', '#4F6E8F', '#66E6A9', '#363F3C'],
} as const;

function referenceBlock(name: string): Record<string, string> {
  const block = new RegExp(`\\[data-theme='${name}'\\] \\{([^}]*)\\}`).exec(
    reference,
  );
  assert.ok(block, `tokens.css has no ${name} theme`);
  return Object.fromEntries(
    [...block[1]!.matchAll(/--([\w-]+): ([^;]+);/g)].map((match) => [
      match[1]!,
      match[2]!,
    ]),
  );
}

/** Distance in OKLab; 0.02 is about one just-noticeable difference. */
function distance(first: string, second: string): number {
  const lab = (hex: string) => {
    const { c, h, l } = hexToOklch(hex);
    const angle = (h * Math.PI) / 180;
    return [l, c * Math.cos(angle), c * Math.sin(angle)] as const;
  };
  const [a, b] = [lab(first), lab(second)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

for (const [member, colors] of Object.entries(samples))
  test(`the generated ${member} theme matches the design system's`, () => {
    const [color1, color2, color3, color4] = colors;
    const tokens = generateThemeTokens({ color1, color2, color3, color4 });
    for (const mode of ['light', 'dark'] as const) {
      const expected = referenceBlock(
        member === 'miko' ? mode : `${member}-${mode}`,
      );
      assert.deepEqual(
        Object.keys(tokens[mode]).sort(),
        Object.keys(expected).sort(),
      );
      for (const name of themeTokenNames) {
        const [found, wanted] = [tokens[mode][name], expected[name]!];
        if (/^#[\da-f]{6}$/.test(wanted))
          assert.ok(
            distance(found, wanted) < 0.02,
            `${mode} ${name}: ${found} is not close to ${wanted}`,
          );
        else assert.equal(found, wanted, `${mode} ${name}`);
      }
    }
  });

test('every theme reaches the required contrast', () => {
  // Hues all around the wheel, from grey to vivid and from dark to light.
  for (let hue = 0; hue < 360; hue += 15)
    for (const chroma of [0, 0.05, 0.15, 0.3])
      for (const lightness of [0.2, 0.5, 0.8, 0.95]) {
        const colour = oklchToHex(lightness, chroma, hue);
        const tokens = generateThemeTokens({
          color1: colour,
          color2: colour,
          color3: colour,
          color4: oklchToHex(lightness, chroma, (hue + 120) % 360),
        });
        for (const mode of ['light', 'dark'] as const) {
          const t = tokens[mode];
          const on = (ink: string, ground: string) =>
            contrastRatio(ink, ground);
          for (const ground of [t.canvas, t.surface, t['surface-raised']]) {
            assert.ok(on(t.text, ground) >= 4.5);
            assert.ok(on(t['text-muted'], ground) >= 4.5);
            assert.ok(on(t['text-brand'], ground) >= 4.5);
            assert.ok(on(t['focus-ring'], ground) >= 3 || ground !== t.canvas);
          }
          for (const action of [
            t.action,
            t['action-hover'],
            t['action-active'],
          ])
            assert.ok(on(t['on-action'], action) >= 4.5, `${colour} ${mode}`);
          if (mode === 'dark') {
            // Cards stand off the page and outlines off the cards.
            assert.ok(on(t.surface, t.canvas) >= 1.2, `${colour} surface`);
            assert.ok(on(t.border, t.surface) >= 1.5, `${colour} border`);
          }
        }
      }
});

test('colour conversion round-trips and clamps to sRGB', () => {
  for (const hex of ['#ff909e', '#2221aa', '#000000', '#ffffff', '#16131a']) {
    const { c, h, l } = hexToOklch(hex);
    assert.equal(oklchToHex(l, c, h), hex);
  }
  // Far outside sRGB: chroma is lowered, lightness and hue stay.
  const clamped = hexToOklch(oklchToHex(0.9, 0.4, 20));
  assert.ok(Math.abs(clamped.l - 0.9) < 0.01);
  assert.ok(Math.abs(clamped.h - 20) < 3);
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
});

test('a colour that is not six hex digits is an error', () => {
  assert.throws(
    () =>
      generateThemeTokens({
        color1: 'red',
        color2: '#000000',
        color3: '#000000',
        color4: '#000000',
      }),
    /Invalid colour: red/,
  );
});

test('the CSS has one block per mode, selected by data-theme', () => {
  const css = renderThemeCss(
    'chr-00015',
    generateThemeTokens({
      color1: '#FF909E',
      color2: '#DD3654',
      color3: '#FFD64F',
      color4: '#FF5B70',
    }),
  );
  assert.match(css, /^\[data-theme='chr-00015-light'\] \{\n {2}--canvas: #/);
  assert.match(css, /\n\[data-theme='chr-00015-dark'\] \{\n {2}--canvas: #/);
  assert.equal(css.match(/--[\w-]+:/g)?.length, themeTokenNames.length * 2);
  assert.match(css, /--decor-brand: #ff909e;/);
});
