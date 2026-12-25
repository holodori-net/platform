import type { GameLocale, SiteLocale } from '@holodori/game-data/language';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  cardShareFacts,
  cardShareGrowth,
  cardShareObtain,
  latestShareCards,
  shareDate,
} from '../src/card-share.ts';
import {
  defaultOgPalettes,
  ogPalette,
  ogPaletteTokens,
  withAlpha,
} from '../src/palette.ts';
import {
  parseShareImagePath,
  type ShareImage,
  shareImageAddress,
  shareImagePath,
} from '../src/share-image.ts';
import { shareNameList, translateShare } from '../src/share-messages.ts';
import {
  cardNameSize,
  cardOg,
  cardSkillSize,
  compareOg,
  connectGridSvg,
  memberOg,
  membersOg,
  type OgNode,
  ogText,
  ogTextPieces,
  siteOg,
} from '../src/templates.ts';

const isSite = (value: string): value is SiteLocale =>
  ['en', 'ja', 'zh-TW'].includes(value);
const isGame = (value: string): value is GameLocale =>
  ['chs', 'cht', 'eng', 'ind', 'jpn', 'kor'].includes(value);
const parse = (path: string) => parseShareImagePath(path, isSite, isGame);

test('share image paths read back as the image they name', () => {
  const images: ShareImage[] = [
    { kind: 'site', site: 'zh-TW' },
    { game: 'cht', id: 'chr-00030', kind: 'member', site: 'zh-TW' },
    { game: 'jpn', id: 'card-00015-5-uniq-0120-00', kind: 'card', site: 'en' },
    { game: 'cht', kind: 'cards', site: 'zh-TW' },
    { game: 'jpn', kind: 'members', site: 'ja' },
    { game: 'cht', kind: 'music', latest: 'm0411', site: 'zh-TW' },
    { game: 'jpn', id: 'm0076', kind: 'song', site: 'ja' },
    {
      game: 'eng',
      ids: ['card-a', 'card-b', 'card-c', 'card-d'],
      kind: 'compare',
      site: 'en',
      total: 6,
    },
  ];
  for (const image of images)
    assert.deepEqual(parse(shareImagePath(image)), image);
  assert.equal(
    shareImagePath(images[1]!),
    '/og/zh-TW/cht/member/chr-00030.jpg',
  );
});

test('an address carries the version its image is cached under', () => {
  const versions = { app: '0123456789', data: 'abcdefghijklmnop' };
  assert.equal(
    shareImageAddress({ kind: 'site', site: 'ja' }, versions),
    '/og/ja/site.jpg?v=0123456',
  );
  const card = { game: 'jpn', id: 'a', kind: 'card', site: 'ja' } as const;
  assert.equal(
    shareImageAddress(card, versions),
    '/og/ja/jpn/card/a.jpg?v=abcdefghijkl.0123456',
  );
  assert.equal(
    shareImageAddress(card, { ...versions, data: undefined }),
    '/og/ja/jpn/card/a.jpg',
  );
  assert.equal(
    shareImageAddress({ ...card, pick: { bloom: 5, level: 80 } }, versions),
    '/og/ja/jpn/card/a.jpg?lv=80&bloom=5&v=abcdefghijkl.0123456',
  );
});

test('the compare image path keeps only the cards it shows', () => {
  const path = shareImagePath({
    game: 'jpn',
    ids: ['a', 'b', 'c', 'd', 'e'],
    kind: 'compare',
    site: 'ja',
    total: 5,
  });
  assert.equal(path, '/og/ja/jpn/compare/5/a,b,c,d.jpg');
});

test('other paths are not share images', () => {
  for (const path of [
    '/og/xx/site.jpg',
    '/og/ja/xxx/member/a.jpg',
    '/og/ja/jpn/member/a.png',
    '/og/ja/jpn/member/a/b.jpg',
    '/og/ja/jpn/deck/a.jpg',
    '/og/ja/jpn/compare/a,b.jpg',
    '/og/ja/jpn/compare/1/a,b.jpg',
    '/og/ja/jpn/compare/9/a,b,c,d,e.jpg',
    '/og/ja/jpn/member/%E0%A4%A.jpg',
    '/og/ja/jpn/music/latest.jpg',
    '/og/ja/jpn/music.jpg',
    '/og/ja/jpn/song/card-1.jpg',
  ])
    assert.equal(parse(path), null, path);
});

test('share texts fill in their values per locale', () => {
  assert.equal(
    translateShare('zh-TW', 'compare.title', { n: 4 }),
    '比較 4 張卡片',
  );
  assert.equal(translateShare('ja', 'member.cards', { n: 5 }), 'カード 5 枚');
  assert.equal(shareNameList('en', ['A', 'B']), 'A, B');
  assert.equal(
    shareNameList('zh-TW', ['A', 'B', 'C', 'D', 'E']),
    'A、B、C、D…',
  );
});

test("the site's own palette is the site's default theme tokens", () => {
  const css = readFileSync(
    fileURLToPath(new URL('../../ui/styles/tokens.css', import.meta.url)),
    'utf8',
  );
  for (const mode of ['light', 'dark'] as const) {
    const block = css.match(
      new RegExp(`\\[data-theme='${mode}'\\][^{]*\\{([^}]*)\\}`),
    )?.[1];
    assert.ok(block, `no ${mode} block in tokens.css`);
    for (const token of ogPaletteTokens) {
      const value: string | undefined = block.match(
        new RegExp(`--${token}:\\s*(#[\\da-f]{6});`, 'i'),
      )?.[1];
      assert.equal(
        defaultOgPalettes[mode][token],
        value?.toLowerCase(),
        `${mode} ${token}`,
      );
    }
  }
});

test("a member's palette takes their tokens and the site's for the rest", () => {
  const palette = ogPalette(
    { 'text-brand': '#5159AE', text: 'red', surface: '#fff' },
    'dark',
  );
  assert.equal(palette['text-brand'], '#5159ae');
  // Only #rrggbb: anything else keeps the site's colour.
  assert.equal(palette.text, defaultOgPalettes.dark.text);
  assert.equal(palette.surface, defaultOgPalettes.dark.surface);
  assert.equal(palette.mode, 'dark');
  assert.deepEqual(ogPalette(null, 'light'), defaultOgPalettes.light);
  assert.equal(withAlpha('#5159ae', 0.15), '#5159ae26');
});

test('the member image wears their theme', () => {
  const palette = ogPalette(
    { 'brand-subtle': '#e6ecff', 'text-brand': '#5159ae' },
    'light',
  );
  const tree = memberOg({
    fontFamily: 'Noto Sans',
    icon: 'icon',
    lead: '0期生',
    motif: null,
    name: 'A',
    palette,
    picture: 'p',
  });
  const json = JSON.stringify(tree);
  assert.match(json, /"background":"#e6ecff"/);
  assert.match(json, /#5159ae26/);
});

test('the connect grid takes the theme colours', () => {
  const palette = ogPalette({ action: '#123456' }, 'light');
  const svg = Buffer.from(
    connectGridSvg(
      [{ affected: true, column: 0, origin: false, row: 0 }],
      1,
      palette,
    ).replace(/^data:image\/svg\+xml;base64,/, ''),
    'base64',
  ).toString();
  assert.match(svg, /fill="#123456"/);
});

test('the compare image shows "+N" in the fourth place past four cards', () => {
  const tree = compareOg({
    fontFamily: 'Noto Sans',
    icon: 'icon',
    pictures: ['a', 'b', 'c', 'd'],
    title: 'Comparing 6 cards',
    total: 6,
  });
  assert.match(ogText(tree), /\+3/);
  const images = (node: OgNode | string): number =>
    typeof node === 'string'
      ? 0
      : (node.type === 'img' ? 1 : 0) +
        [node.props.children ?? []]
          .flat()
          .reduce<number>((sum, child) => sum + images(child), 0);
  // Three cards and the brand icon.
  assert.equal(images(tree), 4);
});

test('the text of a tree is what its fonts must cover', () => {
  const text = ogText(
    siteOg({ fontFamily: 'Noto Sans', icon: 'icon', tagline: '非官方資料庫' }),
  );
  assert.equal(text, 'holodori-net非官方資料庫');
});

test('a card preview names where the card comes from, in Taiwan time', () => {
  const gacha = {
    endAt: '2026-12-06T01:59:59.000Z',
    id: 'g',
    name: '首次10連抽免費！\n舞動之心聖誕時光轉蛋',
    pickup: true,
    startAt: '2026-11-26T02:00:00.000Z',
  };
  assert.equal(
    cardShareObtain('zh-TW', [gacha]),
    '取得方式：舞動之心聖誕時光轉蛋（PICK UP，2026/11/26 – 2026/12/06）',
  );
  assert.equal(
    cardShareObtain('en', [
      { ...gacha, endAt: '2027-01-04T16:30:00.000Z', pickup: false },
    ]),
    // 00:30 on 5 January in Taiwan.
    'How to obtain: 舞動之心聖誕時光轉蛋 (2026/11/26 – 2027/01/05)',
  );
  assert.equal(
    cardShareObtain('ja', [
      {
        ...gacha,
        endAt: null,
        name: 'ホロドリガチャ',
        pickup: false,
        startAt: null,
      },
    ]),
    '入手方法：ホロドリガチャ（常設）',
  );
  assert.equal(cardShareObtain('ja', []), null);
});

test('a card preview names its attribute and specialty', () => {
  assert.equal(
    cardShareFacts('zh-TW', {
      attributeType: 1,
      specializations: ['technique'],
    }),
    '可愛・技巧特化',
  );
  assert.equal(
    cardShareFacts('en', { attributeType: 2, specializations: [] }),
    'Pure',
  );
});

test('card names shrink to 26px, then are cut', () => {
  assert.equal(cardNameSize('菁英聖誕老人來啦！', 460), 32);
  assert.equal(cardNameSize('エリートサンタがやってきた！あ', 460), 30);
  assert.equal(cardNameSize('あ'.repeat(40), 460), 26);
});

test('skill text wraps by character, keeping punctuation and words whole', () => {
  assert.deepEqual(ogTextPieces('在 11 秒內，提升130%'), [
    '在',
    ' ',
    '11',
    ' ',
    '秒',
    '內，',
    '提',
    '升',
    '130%',
  ]);
  assert.deepEqual(ogTextPieces('「星光方格」若'), [
    '「星',
    '光',
    '方',
    '格」',
    '若',
  ]);
});

test('the card preview keeps the whole skill text', () => {
  const long = '很長的技能說明'.repeat(20);
  const tree = cardOg({
    art: null,
    attribute: { icon: null, name: '可愛' },
    fontFamily: 'Noto Sans',
    icon: 'icon',
    member: '櫻巫女',
    name: '菁英聖誕老人來啦！',
    obtain: null,
    palette: defaultOgPalettes.light,
    rows: [
      {
        icon: { kind: 'costume', src: null },
        level: 'Lv.2',
        text: [{ text: long }],
        title: '主動技能',
      },
    ],
    specs: [{ color: '#3b89ff', icon: null, label: '技巧特化' }],
    star: null,
    stars: 5,
    stats: [],
    total: { label: '合計', value: '25,920' },
  });
  const text = ogText(tree);
  assert.ok(text.includes(long), text);
  assert.doesNotMatch(text, /…/);
});

test('the card preview keeps a number and its sign together', () => {
  const tree = cardOg({
    art: null,
    attribute: { icon: null, name: '可愛' },
    fontFamily: 'Noto Sans',
    icon: 'icon',
    member: '櫻巫女',
    name: '菁英聖誕老人來啦！',
    obtain: null,
    palette: defaultOgPalettes.light,
    rows: [
      {
        icon: { kind: 'costume', src: null },
        level: 'Lv.2',
        // skillTextSegments gives numbers their own runs.
        text: [{ text: '機率提升' }, { text: '45' }, { text: '%' }],
        title: '特殊技能',
      },
    ],
    specs: [{ color: '#3b89ff', icon: null, label: '技巧特化' }],
    star: null,
    stars: 5,
    stats: [],
    total: { label: '合計', value: '25,920' },
  });
  const pieces: string[] = [];
  const walk = (node: OgNode | string) => {
    if (typeof node === 'string') return;
    const children = node.props.children;
    if (typeof children === 'string') pieces.push(children);
    else if (Array.isArray(children)) children.forEach(walk);
    else if (children) walk(children);
  };
  walk(tree);
  assert.ok(pieces.includes('45%'), pieces.join('|'));
  assert.ok(!pieces.includes('%'), pieces.join('|'));
});

test('the skill list shrinks only when it would overflow', () => {
  const row = (length: number) => ({ text: [{ text: '說'.repeat(length) }] });
  assert.deepEqual(cardSkillSize([row(60), row(60)], 402, 474), {
    fontSize: 16,
    gap: 14,
    lineHeight: 21,
  });
  // Five rows of six lines at 16px need about 780px.
  assert.equal(
    cardSkillSize(
      Array.from({ length: 5 }, () => row(140)),
      402,
      474,
    ).fontSize,
    14,
  );
  assert.equal(
    cardSkillSize(
      Array.from({ length: 5 }, () => row(78)),
      402,
      474,
    ).fontSize,
    15,
  );
});

test('the cards preview shows the latest batch, filled up with older cards', () => {
  const card = (
    id: string,
    addedAt: null | string,
    removedAt: null | string = null,
  ) => ({
    addedAt,
    id,
    removedAt,
  });
  const latest = latestShareCards([
    card('a', '2026-12-05T10:21:58.000Z'),
    card('d', '2026-12-15T12:30:54.214Z'),
    card('b', '2026-12-15T12:30:54.214Z'),
    card('x', '2026-12-16T00:00:00.000Z', '2026-12-16T01:00:00.000Z'),
    card('c', '2026-11-25T02:19:36.000Z'),
    card('e', '2026-12-05T10:21:58.000Z'),
    card('n', null),
  ]);
  assert.deepEqual(
    latest.cards.map(({ card, isNew }) => [card.id, isNew]),
    [
      ['b', true],
      ['d', true],
      ['a', false],
      ['e', false],
    ],
  );
  assert.deepEqual(latest.batch, {
    addedAt: '2026-12-15T12:30:54.214Z',
    count: 2,
  });
  // 20:30 in Taiwan.
  assert.equal(shareDate('2026-12-15T12:30:54.214Z'), '2026/12/15');
  // Midnight in Taiwan is the next day; 23:30 the day before is not.
  assert.equal(shareDate('2026-01-04T16:00:00.000Z'), '2026/01/05');
  assert.equal(shareDate('2026-01-04T15:30:00.000Z'), '2026/01/04');
});

test('a downloaded card image carries its level and bloom stage', () => {
  const path = shareImagePath({
    game: 'cht',
    id: 'card-a',
    kind: 'card',
    pick: { bloom: 0, level: 40 },
    site: 'zh-TW',
  });
  assert.equal(path, '/og/zh-TW/cht/card/card-a.jpg?lv=40&bloom=0');
  const themed = (theme: { member: null | string; mode: 'dark' | 'light' }) =>
    shareImagePath({
      game: 'cht',
      id: 'card-a',
      kind: 'card',
      pick: { bloom: 0, level: 40 },
      site: 'zh-TW',
      theme,
    });
  assert.equal(
    themed({ member: 'chr-04010', mode: 'dark' }),
    '/og/zh-TW/cht/card/card-a.jpg?lv=40&bloom=0&mode=dark&theme=chr-04010',
  );
  assert.equal(
    themed({ member: null, mode: 'light' }),
    '/og/zh-TW/cht/card/card-a.jpg?lv=40&bloom=0&mode=light',
  );
});

test('a card is grown only to a level and stage it has', () => {
  const growth = {
    levelLimits: [
      { levelLimit: 2, limitBreakCount: 0 },
      { levelLimit: 3, limitBreakCount: 1 },
    ],
    levels: [
      { level: 1, parameterBaseValue: 1000 },
      { level: 2, parameterBaseValue: 2000 },
      { level: 3, parameterBaseValue: 3000 },
    ],
    potentials: [{ effectType: 1, upgradeCount: 1, value: 2 }],
    weightsPermil: { performance: 300, sense: 300, technique: 400 },
  } as unknown as Parameters<typeof cardShareGrowth>[0];
  const top = cardShareGrowth(growth)!;
  assert.equal(top.level, 3);
  assert.equal(top.bloom, 1);
  assert.equal(top.skillLevels.activeSkill, 2);
  const low = cardShareGrowth(growth, { bloom: 0, level: 1 })!;
  assert.equal(low.skillLevels.activeSkill, 1);
  assert.ok(low.total < top.total);
  assert.equal(cardShareGrowth(growth, { bloom: 0, level: 4 }), null);
  assert.equal(cardShareGrowth(growth, { bloom: 2, level: 3 }), null);
  assert.equal(cardShareGrowth(growth, { bloom: 0, level: 0 }), null);
});

test('the members image fills its wall from the members it has', () => {
  const tree = membersOg({
    fontFamily: 'Noto Sans',
    lead: '2 位成員・1 個組合',
    members: [
      { color: '6878FF', picture: 'a' },
      { color: null, picture: null },
    ],
    title: '成員',
  });
  const pictures = (node: OgNode | string): string[] =>
    typeof node === 'string'
      ? []
      : [
          ...(node.type === 'img' ? [String(node.props.src)] : []),
          ...[node.props.children ?? []]
            .flat()
            .flatMap((child) => pictures(child)),
        ];
  // 15 by 8 icons, the members repeated in turn; one has no picture.
  assert.equal(pictures(tree).length, 60);
  assert.equal(ogText(tree), 'holodori-net成員2 位成員・1 個組合');
});
