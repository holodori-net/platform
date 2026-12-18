import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  defaultPrefs,
  localizedPath,
  parsePrefs,
  themeName,
} from '../app/utils/prefs.ts';

test('parsePrefs gives the defaults for anything that is not settings', () => {
  assert.deepEqual(parsePrefs(undefined), defaultPrefs());
  assert.deepEqual(parsePrefs('dark'), defaultPrefs());
  assert.deepEqual(parsePrefs({ mode: 'sepia', theme: 7 }), defaultPrefs());
});

test('parsePrefs keeps valid settings', () => {
  assert.deepEqual(
    parsePrefs({
      game: 'cht',
      install: false,
      memberAuto: false,
      mode: 'dark',
      site: 'zh-TW',
      theme: { icon: 'objects/33/336a.webp', id: 'chr-00015' },
    }),
    {
      game: 'cht',
      install: false,
      memberAuto: false,
      mode: 'dark',
      site: 'zh-TW',
      theme: { icon: 'objects/33/336a.webp', id: 'chr-00015' },
    },
  );
});

test('parsePrefs drops a theme or an icon that could not be ours', () => {
  assert.equal(parsePrefs({ theme: { id: "x'] { } html" } }).theme, null);
  assert.deepEqual(
    parsePrefs({ theme: { icon: 'https://evil.example/a.png', id: 'chr-1' } })
      .theme,
    { icon: null, id: 'chr-1' },
  );
  assert.deepEqual(
    parsePrefs({ theme: { icon: '../../secret', id: 'chr-1' } }).theme,
    { icon: null, id: 'chr-1' },
  );
});

test('themeName names the site theme and member themes', () => {
  assert.equal(themeName(null, false), 'light');
  assert.equal(themeName(null, true), 'dark');
  assert.equal(themeName('chr-00017', true), 'chr-00017-dark');
});

test('localizedPath swaps the locales and keeps the rest', () => {
  assert.equal(
    localizedPath('/zh-TW/cht/cards?q=a#top', 'ja', 'jpn'),
    '/ja/jpn/cards?q=a#top',
  );
  assert.equal(localizedPath('/zh-TW/cht/', 'en', 'cht'), '/en/cht/');
  assert.equal(localizedPath('/zh-TW/cht', 'en', 'eng'), '/en/eng');
  assert.equal(localizedPath('/zh-TW/cht?x=1', 'en', 'eng'), '/en/eng?x=1');
});
