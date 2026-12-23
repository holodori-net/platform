import assert from 'node:assert/strict';
import { test } from 'node:test';

import { autospace, autospaceCount } from '../src/autospace.ts';
import { defaultOgPalettes } from '../src/palette.ts';
import { cardOg, type OgNode, ogText } from '../src/templates.ts';

/** The text with its hair spaces made visible. */
const shown = (text: string) => autospace(text).replaceAll('\u200a', '|');

test('Chinese and Japanese get a gap at Latin letters and digits', () => {
  assert.equal(shown('獲得3個Live獎牌'), '獲得|3|個|Live|獎牌');
  assert.equal(shown('ログインボーナス1'), 'ログインボーナス|1');
  assert.equal(shown('スコアが75%UP'), 'スコアが|75%UP');
  assert.equal(shown('時々2人'), '時々|2|人');
  assert.equal(autospaceCount('獲得3個Live獎牌'), 4);
});

test('spaces, punctuation and other scripts get none', () => {
  for (const text of [
    '在 11 秒內',
    '「Live」・5、（A）',
    '45%的',
    'Dazzling Private Meeting',
    '홀로라이브5기생',
    '漢字한글',
    '全角ＡＢＣ１２３',
  ])
    assert.equal(shown(text), text);
  assert.equal(autospace(autospace('第5期')), autospace('第5期'));
});

test('skill text gets the gap after the item before it', () => {
  const tree = cardOg({
    art: null,
    attribute: { icon: null, name: '快樂' },
    fontFamily: 'Noto Sans',
    icon: 'icon',
    member: '雪花菈米',
    name: 'Live之夜',
    obtain: null,
    palette: defaultOgPalettes.light,
    rows: [
      {
        icon: { kind: 'costume', src: null },
        level: null,
        text: [
          { text: '有4名' },
          { attribute: 'attribute-icon', text: 'Happy' },
          { attribute: null, text: '類型' },
          { text: '2' },
        ],
        title: '技能',
      },
    ],
    specs: [],
    star: null,
    stars: 5,
    stats: [],
    total: { label: '合計', value: '1' },
  });
  assert.ok(ogText(tree).includes('Live\u200a之夜'));
  const gaps: Record<string, unknown> = {};
  const walk = (node: OgNode | string) => {
    if (typeof node === 'string') return;
    const { children, style } = node.props;
    if (style?.marginRight !== undefined)
      gaps[ogText(node)] = style.marginRight;
    [children ?? []].flat().forEach(walk);
  };
  walk(tree);
  // None before the attribute's icon, and none at the end.
  assert.deepEqual(gaps, { 4: 1.6, Happy: 1.6, 有: 1.6, 類型: 1.6 });
});
