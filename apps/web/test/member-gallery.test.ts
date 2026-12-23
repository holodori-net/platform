import type { MemberPicturesPayload } from '@holodori/game-data/model/member-pages';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import type { Projected } from '../app/utils/api-types.ts';

import { gallerySections, viewerPicture } from '../app/utils/member-gallery.ts';

const pictures = JSON.parse(
  await readFile(
    new URL(
      '../../../scripts/web-layout/fixtures/member-pictures-cht.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as Projected<MemberPicturesPayload>;
const sections = gallerySections(pictures, '戌神沁音', 'zh-TW');
const section = (id: string) => sections.find((entry) => entry.id === id)!;

test('the sections come in the order of the page', () => {
  assert.deepEqual(
    sections.map(({ id }) => id),
    [
      'full',
      'outfits',
      'goods',
      'stickers',
      'titles',
      'birthday',
      'faces',
      'live-skin',
      'icons',
    ],
  );
});

test('titles are grouped by how they are earned', () => {
  assert.deepEqual(
    section('titles').groups.map((group) => [
      group.key,
      group.pictures.map(({ tile }) => tile),
    ]),
    [
      ['goal', ['解鎖holo成員', 'Rank10', 'Rank30']],
      ['membership', ['加入特典', '會員資格稱號 No.1', '會員資格稱號 No.2']],
      ['rating', ['TOP1', 'TOP10', 'TOP100', 'TOP1000']],
      ['score', ['500', '1000', '1500']],
    ],
  );
});

test('only the outfits of lives lead to a card', () => {
  const [live, park] = section('outfits').groups;
  assert.ok(live!.pictures.every(({ cardId }) => cardId));
  assert.ok(park!.pictures.every(({ cardId }) => !cardId));
});

test('the medals the stickers cost are named', () => {
  assert.match(section('stickers').groups[1]!.note!, /^用會員獎牌（.+）在/);
});

test('what the data lacks has no section', () => {
  const none = gallerySections(
    { ...pictures, birthdays: [], faces: [] },
    '戌神沁音',
    'en',
  );
  assert.ok(!none.some(({ id }) => id === 'birthday' || id === 'faces'));
});

test('the viewer loads the original of every picture', () => {
  const url = (path: null | string) => path;
  for (const { groups } of sections)
    for (const { pictures: shown } of groups)
      for (const picture of shown) {
        const { image, item } = viewerPicture(picture, url);
        assert.equal(image, picture.image);
        assert.equal(item?.image, picture.item?.image);
      }
});
