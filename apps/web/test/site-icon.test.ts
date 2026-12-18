import assert from 'node:assert/strict';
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
      icon32: 'objects/a/32.png',
      icon192: 'objects/a/192.png',
      logo: 'objects/a/logo.webp',
    },
    asset,
  );
  assert.equal(icons.icon32, 'https://assets.test/objects/a/32.png');
  // Without its small logo the theme's full thumbnail stands in.
  assert.equal(icons.logo, 'https://assets.test/objects/a/logo.webp');
  assert.equal(icons.icon512, siteIcons.icon512);
  // Data built before the icons: the logo stands in for the favicon.
  assert.equal(
    themeIcons({ logo: 'objects/a/logo.webp' }, asset).icon32,
    'https://assets.test/objects/a/logo.webp',
  );
  assert.deepEqual(themeIcons(null, asset), siteIcons);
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
