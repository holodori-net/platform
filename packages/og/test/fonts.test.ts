import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ogFontFamily } from '../src/build.ts';
import { ogFontRequests } from '../src/fonts.ts';

const first = (...args: Parameters<typeof ogFontFamily>) =>
  ogFontFamily(...args).split(', ')[0];

test('Han characters take the shapes of the game text, else of the site', () => {
  assert.equal(first('zh-TW', 'jpn'), 'Noto Sans JP');
  assert.equal(first('ja', 'cht'), 'Noto Sans TC');
  assert.equal(first('zh-TW', 'chs'), 'Noto Sans SC');
  assert.equal(first('ja', 'kor'), 'Noto Sans JP');
  assert.equal(first('zh-TW', 'kor'), 'Noto Sans TC');
});

test('every family stays as a fallback for text the first one lacks', () => {
  for (const game of ['jpn', 'kor', 'cht', 'chs', null] as const)
    assert.deepEqual(ogFontFamily('zh-TW', game).split(', ').sort(), [
      'Noto Sans',
      'Noto Sans JP',
      'Noto Sans KR',
      'Noto Sans SC',
      'Noto Sans TC',
    ]);
});

test('Hangul and Simplified Chinese ask for the fonts that have them', () => {
  const names = (children: string) =>
    new Set(
      ogFontRequests({ props: { children }, type: 'div' }).map(
        (request) => request.name,
      ),
    );
  assert.ok(names('토키노 소라').has('Noto Sans KR'));
  assert.ok(names('时乃空').has('Noto Sans SC'));
  assert.deepEqual([...names('Tokino Sora')], ['Noto Sans']);
});
