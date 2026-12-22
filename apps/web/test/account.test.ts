import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  accountMessages,
  translateAccount,
} from '../app/utils/account-messages.ts';
import {
  accountError,
  appBrowser,
  browserUrl,
  clockTime,
  isPlayerId,
  normalizePlayerId,
  returnPath,
  timeAgo,
  timeLeft,
} from '../app/utils/account.ts';

const origin = 'https://www.holodori.net';

test('a player ID is read as people type and paste it', () => {
  assert.equal(normalizePlayerId(' k4tz 81qa\n'), 'K4TZ81QA');
  assert.equal(normalizePlayerId('Ｋ４ＴＺ８１ＱＡ'), 'K4TZ81QA');
  assert.ok(isPlayerId('K4TZ81QA'));
  for (const wrong of ['', 'K4TZ81Q', 'K4TZ81QAA', 'K4TZ-1QA', 'k4tz81qa'])
    assert.ok(!isPlayerId(wrong), wrong);
});

test('signing in goes back to this site only', () => {
  assert.equal(
    returnPath('/zh-TW/cht/cards?sort=new#top', origin),
    '/zh-TW/cht/cards?sort=new#top',
  );
  assert.equal(returnPath('/a/../b', origin), '/b');
  for (const wrong of [
    undefined,
    null,
    ['/a', '/b'],
    '',
    'cards',
    '//example.com/',
    '/\\example.com/',
    '/\t/example.com/',
    '\t//example.com/',
    '/.//example.com/',
    'https://example.com/',
    'javascript:alert(1)',
    '/zh-TW/cht/login?return_to=/',
  ])
    assert.equal(returnPath(wrong, origin), null, String(wrong));
});

const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const android = 'Mozilla/5.0 (Linux; Android 16; Pixel 10';
const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0';

test('browsers inside apps are told from real ones', () => {
  assert.equal(
    appBrowser(`${iphone} Mobile/15E148 Safari Line/15.19.0`),
    'line',
  );
  assert.equal(
    appBrowser(
      `${android}; wv) ${chrome} Mobile Safari/537.36 Line/15.19.0/IAB`,
    ),
    'line',
  );
  for (const app of [
    `${iphone} Mobile/23B85 Instagram 410.0.0.29.70 (iPhone18,1)`,
    `${iphone} Mobile/23B85 [FBAN/FBIOS;FBAV/540.0.0.38.70]`,
    `${iphone} Mobile/23B85 Barcelona 410.0.0.29.70`,
    `${android}; wv) ${chrome} Mobile Safari/537.36`,
  ])
    assert.equal(appBrowser(app), 'other', app);
  for (const real of [
    `${iphone} Version/26.1 Mobile/15E148 Safari/604.1`,
    // The site installed on an iPhone.
    `${iphone} Mobile/15E148`,
    `${iphone} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`,
    `${android}) ${chrome} Mobile Safari/537.36`,
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36`,
  ])
    assert.equal(appBrowser(real), null, real);
});

test('an app hands the page to the phone’s browser', () => {
  const page = `${origin}/zh-TW/cht/login?return_to=%2Fja%2Fjpn%2F`;
  assert.equal(
    browserUrl(page, 'line', iphone),
    `${page}&openExternalBrowser=1`,
  );
  assert.equal(browserUrl(page, 'other', iphone), `x-safari-${page}`);
  assert.equal(
    browserUrl(page, 'other', `${android}; wv)`),
    'intent://www.holodori.net/zh-TW/cht/login?return_to=%2Fja%2Fjpn%2F#Intent;scheme=https;action=android.intent.action.VIEW;end',
  );
  assert.equal(browserUrl(page, 'other', 'Windows'), null);
});

const now = new Date(2026, 11, 23, 23, 10).getTime();
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

test('times are written by how far away they are', () => {
  assert.equal(timeAgo(ago(0.5), now, 'zh-Hant-TW'), null);
  // The clocks of the page and the server differ a little.
  assert.equal(timeAgo(ago(-1), now, 'zh-Hant-TW'), null);
  assert.equal(timeAgo(ago(5), now, 'zh-Hant-TW'), '5 分鐘前');
  assert.equal(timeAgo(ago(7 * 60 + 59), now, 'zh-Hant-TW'), '7 小時前');
  assert.equal(timeAgo(ago(1), now, 'en'), '1 minute ago');
  assert.equal(timeAgo(ago(24 * 60), now, 'en'), '2026/12/22 23:10');
  assert.equal(clockTime(ago(-30), now), '23:40');
  assert.equal(clockTime(ago(-50), now), '2026/12/24 00:00');
  assert.equal(timeLeft(ago(-9.2), now), '9:12');
  assert.equal(timeLeft(ago(1), now), '0:00');
});

test('an error keeps what the API says, and anything else is the network', () => {
  assert.deepEqual(
    accountError({
      data: { error: { code: 'sync_limit', message: '', retryAt: 'then' } },
    }),
    { code: 'sync_limit', retryAt: 'then', status: null },
  );
  for (const other of [
    new Error('x'),
    null,
    { data: '<html>' },
    { data: null },
  ])
    assert.equal(accountError(other).code, 'network');
});

test('every language has the same account texts with the same blanks', () => {
  const blanks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  const { en, ja, 'zh-TW': zh } = accountMessages;
  for (const key of Object.keys(zh) as (keyof typeof zh)[]) {
    assert.deepEqual(blanks(en[key]), blanks(zh[key]), key);
    assert.deepEqual(blanks(ja[key]), blanks(zh[key]), key);
  }
  assert.equal(
    translateAccount('en', 'unbind.next', { name: 'A{name}' }),
    '“A{name}” becomes your default.',
  );
});
