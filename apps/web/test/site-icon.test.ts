import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { lightToken } from '../app/utils/member-theme.ts';
import {
  chosenTheme,
  siteIcons,
  themeIcons,
  webManifest,
} from '../app/utils/site-icon.ts';

const asset = (path: null | string | undefined) =>
  path ? `https://assets.test/${path}` : null;

test("a theme's icons come from its images, with the site's own as fallback", () => {
  const icons = themeIcons(
    {
      icon192: 'objects/a/192.png',
      logo: 'objects/a/logo.webp',
    },
    asset,
  );
  assert.equal(icons.icon192, 'https://assets.test/objects/a/192.png');
  // Without its small logo the theme's full thumbnail stands in.
  assert.equal(icons.logo, 'https://assets.test/objects/a/logo.webp');
  assert.equal(icons.icon512, siteIcons.icon512);
  assert.deepEqual(themeIcons(null, asset), siteIcons);
});

test('favicon.ico is an icon file with the 32 and 192 px pictures', () => {
  const file = readFileSync(new URL('../public/favicon.ico', import.meta.url));
  // Reserved, type 1 (icon), number of pictures.
  assert.deepEqual(
    [0, 2, 4].map((at) => file.readUInt16LE(at)),
    [0, 1, 2],
  );
  const pictures = [6, 22].map((entry) => {
    const at = file.readUInt32LE(entry + 12);
    const png = file.subarray(at, at + file.readUInt32LE(entry + 8));
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    // The width and height in the PNG header, and the entry's own width.
    return [png.readUInt32BE(16), png.readUInt32BE(20), file[entry]];
  });
  assert.deepEqual(pictures, [
    [32, 32, 32],
    [192, 192, 192],
  ]);
});

test('the chosen theme is read from the settings cookie, encoded or not', () => {
  const value = JSON.stringify({
    mode: 'dark',
    theme: { icon: null, id: 'chr-00017' },
  });
  assert.equal(chosenTheme(value), 'chr-00017');
  assert.equal(chosenTheme(encodeURIComponent(value)), 'chr-00017');
  assert.equal(chosenTheme(JSON.stringify({ theme: null })), null);
  assert.equal(chosenTheme(JSON.stringify({ theme: { id: '../x' } })), null);
  assert.equal(chosenTheme('not json'), null);
  assert.equal(chosenTheme(undefined), null);
});

test('the manifest lists the any and maskable icons in the theme colours', () => {
  const manifest = webManifest(siteIcons, {
    background: '#fff',
    theme: '#f00',
  });
  assert.equal(manifest.theme_color, '#f00');
  assert.equal(manifest.name, 'holodori-net');
  assert.equal(manifest.short_name, 'holodori-net');
  assert.deepEqual(
    manifest.icons.map((icon) => [icon.src, icon.sizes, icon.purpose]),
    [
      ['/icon-192.png', '192x192', 'any'],
      ['/icon-512.png', '512x512', 'any'],
      ['/icon-maskable-192.png', '192x192', 'maskable'],
      ['/icon-maskable-512.png', '512x512', 'maskable'],
    ],
  );
});

test("lightToken reads a token of a theme's light variant", () => {
  const rule =
    "html[data-theme='chr-1-light']{--canvas: #fff9f0;--header: #fde;}html[data-theme='chr-1-dark']{--canvas: #111;}";
  assert.equal(lightToken(rule, 'canvas'), '#fff9f0');
  assert.equal(lightToken(rule, 'header'), '#fde');
  assert.equal(lightToken(rule, 'surface'), null);
  assert.equal(lightToken(null, 'canvas'), null);
});
