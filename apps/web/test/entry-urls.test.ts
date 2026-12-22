import assert from 'node:assert/strict';
import { test } from 'node:test';

import { entryRedirect } from '../app/utils/entry-urls.ts';
import {
  entryLocales,
  gameLocaleFromAcceptLanguage,
} from '../app/utils/locales.ts';

const visitor = () => ({ game: 'kor' as const, site: 'en' as const });
const to = (path: string) => entryRedirect(path, visitor);
const none = { game: null, site: null };

test('page addresses without locales go to the visitor’s locales', () => {
  assert.equal(to('/cards'), '/en/kor/cards');
  assert.equal(to('/cards/compare'), '/en/kor/cards/compare');
  assert.equal(
    to('/cards/card-00001-3-nrml-0000-00'),
    '/en/kor/cards/card-00001-3-nrml-0000-00',
  );
  assert.equal(to('/music/m0001'), '/en/kor/music/m0001');
  assert.equal(to('/members/'), '/en/kor/members/');
  assert.equal(to('/about'), '/en/kor/about');
  assert.equal(to('/privacy'), '/en/kor/privacy');
  assert.equal(to('/terms'), '/en/kor/terms');
});

test('other addresses are left alone', () => {
  for (const path of [
    '/',
    '/ja/jpn/cards',
    '/app-shell',
    '/og/site/ja.jpg',
    '/sitemap.xml',
    '/robots.txt',
    '/_nuxt/entry.js',
    '/cardsx',
    '/songs',
  ])
    assert.equal(to(path), null, path);
});

test('first visits pick the game language from the browser languages', () => {
  assert.equal(gameLocaleFromAcceptLanguage('ko-KR,ko;q=0.9'), 'kor');
  assert.equal(gameLocaleFromAcceptLanguage('id-ID,id;q=0.9'), 'ind');
  assert.equal(gameLocaleFromAcceptLanguage('zh-CN,zh;q=0.9'), 'chs');
  assert.equal(gameLocaleFromAcceptLanguage('zh-Hans-SG'), 'chs');
  assert.equal(gameLocaleFromAcceptLanguage('zh-TW'), 'cht');
  assert.equal(gameLocaleFromAcceptLanguage('zh-HK'), 'cht');
  assert.equal(gameLocaleFromAcceptLanguage('fr-FR,de'), null);
  assert.equal(gameLocaleFromAcceptLanguage(undefined), null);
});

test('entry locales: saved choice first, then browser, then Japanese', () => {
  assert.deepEqual(entryLocales('ko-KR,ko;q=0.9,en;q=0.8', none), {
    game: 'kor',
    site: 'en',
  });
  assert.deepEqual(entryLocales('zh-CN', none), { game: 'chs', site: 'zh-TW' });
  assert.deepEqual(entryLocales(undefined, none), { game: 'jpn', site: 'ja' });
  assert.deepEqual(entryLocales('fr', none), { game: 'jpn', site: 'ja' });
  assert.deepEqual(entryLocales('ko', { game: 'eng', site: 'en' }), {
    game: 'eng',
    site: 'en',
  });
});
