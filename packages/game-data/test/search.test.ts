import assert from 'node:assert/strict';
import { test } from 'node:test';

import { memberImages, noAssets } from '../src/model/assets.ts';
import { buildSearchDocuments, createSearch } from '../src/search.ts';
import { cardItem, cardList, text } from './fixtures.ts';

const documents = buildSearchDocuments({
  cards: cardList(
    [
      cardItem('card-miko', {
        characterName: text('さくらみこ', 'Sakura Miko'),
        costumeId: 'cos-1',
        name: text('エリートサンタがやってきた!', 'Elite Santa Is Here!'),
      }),
      cardItem('card-lamy', {
        characterId: 'chr-2',
        characterName: text('雪花ラミィ', 'Yukihana Lamy'),
        name: text('ほろ酔い乙女', 'Tipsy Maiden'),
      }),
    ],
    {
      costumes: {
        'cos-1': {
          leaderSkillId: null,
          name: text('スターライト', 'Starlight'),
        },
      },
    },
  ),
  groups: [
    {
      characterIds: ['chr-2'],
      id: 'grp-5',
      name: text('5期生', 'Gen 5'),
      order: 1,
    },
  ],
  members: [
    {
      aliases: ['みこち', 'Mikochi'],
      assetId: null,
      color1: null,
      id: 'chr-1',
      images: memberImages(noAssets, null),
      isPlayable: true,
      name: text('さくらみこ', 'Sakura Miko'),
      order: 1,
      productionId: null,
      shortName: text('みこ', 'Miko'),
    },
    {
      aliases: [],
      assetId: null,
      color1: null,
      id: 'chr-2',
      images: memberImages(noAssets, null),
      isPlayable: true,
      name: text('雪花ラミィ', 'Yukihana Lamy'),
      order: 2,
      productionId: null,
      shortName: text('ラミィ', 'Lamy'),
    },
  ],
  music: [
    {
      characterIds: ['chr-2'],
      credits: { arranger: null, composer: text('山田太郎'), lyricist: null },
      id: 'm0002',
      singer: text('雪花ラミィ', 'Yukihana Lamy'),
      title: text('乙女よ求めよQ.E.D.', 'Girls seeks Q.E.D.'),
      titleJa: '乙女よ求めよQ.E.D.',
      titleRubyJa: 'おとめよもとめよきゅーいーでぃー',
    },
    {
      characterIds: ['chr-1', 'chr-2'],
      credits: { arranger: null, composer: null, lyricist: null },
      id: 'm0003',
      singer: text('ホロライブ', 'hololive'),
      title: text('ほろ酔いデュエット', 'Tipsy Duet'),
      titleJa: 'ほろ酔いデュエット',
      titleRubyJa: 'ほろよいでゅえっと',
    },
  ],
});
const search = createSearch(documents);
const found = (query: string) =>
  search(query).map((hit) => `${hit.kind}:${hit.id}`);

test('documents hold each name once per distinct text', () => {
  const miko = documents.find((document) => document.id === 'member:chr-1');
  assert.deepEqual(miko, {
    costume: '',
    credit: '',
    group: '',
    id: 'member:chr-1',
    kind: 'member',
    member: '',
    name: 'さくらみこ\nSakura Miko\nみこち\nMikochi',
    ref: 'chr-1',
  });
  assert.equal(documents.length, 6);
});

test('any part of a Japanese name matches, in any game language', () => {
  assert.deepEqual(found('みこ').sort(), [
    'card:card-miko',
    'member:chr-1',
    'song:m0003',
  ]);
  assert.deepEqual(found('ラミ').sort(), [
    'card:card-lamy',
    'member:chr-2',
    'song:m0002',
    'song:m0003',
  ]);
  assert.deepEqual(found('サンタ'), ['card:card-miko']);
  assert.deepEqual(found('こみ'), []);
});

test('Latin words match by prefix, ignoring case, and all terms must match', () => {
  assert.deepEqual(found('SAK').sort(), [
    'card:card-miko',
    'member:chr-1',
    'song:m0003',
  ]);
  assert.deepEqual(found('elite san'), ['card:card-miko']);
  assert.deepEqual(found('elite lamy'), []);
  assert.deepEqual(found('ｓｔａｒｌｉｇｈｔ'), ['card:card-miko']);
});

test('members are found by their group, and a name ranks its owner first', () => {
  assert.deepEqual(found('5期生'), ['member:chr-2']);
  assert.deepEqual(found('gen 5'), ['member:chr-2']);
  assert.equal(found('miko')[0], 'member:chr-1');
});

test('a member and its cards are found by an alias', () => {
  assert.deepEqual(found('mikochi').sort(), [
    'card:card-miko',
    'member:chr-1',
    'song:m0003',
  ]);
  assert.deepEqual(found('こち').sort(), [
    'card:card-miko',
    'member:chr-1',
    'song:m0003',
  ]);
});

test('songs are found by title, reading, singer credit and writers', () => {
  const song = documents.find((document) => document.id === 'song:m0002');
  assert.deepEqual(song, {
    costume: '',
    credit: '山田太郎',
    group: '雪花ラミィ\nYukihana Lamy',
    id: 'song:m0002',
    kind: 'song',
    member: '雪花ラミィ\nYukihana Lamy',
    name: '乙女よ求めよQ.E.D.\nGirls seeks Q.E.D.\nおとめよもとめよきゅーいーでぃー',
    ref: 'm0002',
  });
  assert.deepEqual(found('girls seeks'), ['song:m0002']);
  assert.deepEqual(found('きゅーいー'), ['song:m0002']);
  assert.deepEqual(found('山田'), ['song:m0002']);
  assert.deepEqual(found('hololive'), ['song:m0003']);
});

test('spaces and punctuation are ignored: QED finds Q.E.D.', () => {
  assert.deepEqual(found('QED'), ['song:m0002']);
  assert.deepEqual(found('Q.E.D.'), ['song:m0002']);
  assert.deepEqual(found('girlsseeks'), ['song:m0002']);
  assert.deepEqual(found('求めよQED'), ['song:m0002']);
});

test('a hit tells the fields it was found in', () => {
  const byId = (query: string, id: string) =>
    search(query)
      .find((hit) => hit.id === id)
      ?.fields.sort();
  assert.deepEqual(byId('tipsy', 'm0003'), ['name']);
  assert.deepEqual(byId('lamy', 'm0002'), ['group', 'member']);
});
