import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import type { AssetResolver } from '../src/model/assets.ts';
import type { CharacterData } from '../src/model/characters.ts';

import { payloadSchemas, sqliteFromTables } from '../src/index.ts';
import { gameLocales } from '../src/language.ts';
import { withGameDatabase } from '../src/source/database.ts';
import { plainLink, readMemberPages } from '../src/source/member-pages.ts';
import { cardItem, text } from './fixtures.ts';

const { rules } = JSON.parse(
  readFileSync(
    new URL('fixtures/asset-index-rules.json', import.meta.url),
    'utf8',
  ),
) as { rules: { name: string }[] };

const character = (
  number: string,
  overrides: Partial<CharacterData> = {},
): CharacterData => ({
  aliases: [],
  assetId: number,
  bgmAssetId: `bgm_chr_profile_${number}`,
  birthday: { day: 5, month: 3 },
  color1: null,
  color2: null,
  color3: null,
  color4: null,
  color5: null,
  comment: text('にゃっはろー', 'Nyahello'),
  debutDate: { day: 1, month: 8, year: 2018 },
  defaultCostumeId: '',
  defaultSdCostumeId: '',
  description: text('紹介'),
  dominantHandType: 1,
  fanName: null,
  growth: {
    levelGroupId: null,
    skillTreeNodePositionGroupId: null,
    skillTreePointId: null,
  },
  id: `chr-${number}`,
  isPlayable: true,
  isTutorial: null,
  name: text(`名前${number}`, `Name ${number}`),
  order: Number(number),
  personalityType: null,
  productionId: null,
  regularGroupIds: [],
  regularGroupName: null,
  sdPersonalityType: null,
  shortName: text(number),
  xUrl: 'https://twitter.com/member?s=20',
  youtubeUrl: 'https://www.youtube.com/channel/UCx?sub_confirmation=1',
  ...overrides,
});

const voice = (id: string, member: string, more: object = {}) => ({
  character_id: `chr-${member}`,
  id: `cv-${id}`,
  name_lang_id: `name-${id}`,
  order: 1,
  text_lang_id: `text-${id}`,
  voice_asset_id: `vo_${id}`,
  ...more,
});
const inCategory = (category: string, order: number) => ({
  character_voice_category_id: `character_voice_category-${category}`,
  order,
});

const tables: Record<string, unknown[]> = {
  CharacterVoice: [
    voice('live', '00001', inCategory('live', 1)),
    voice('sys-2', '00001', inCategory('system', 2)),
    voice('sys-1', '00001', inCategory('system', 1)),
    voice('card', '00001', {
      ...inCategory('member', 1),
      view_condition_group_id: 'cd-obtain-card-00001-5-uniq-0001-00',
    }),
    voice('a-1', '00001'),
    voice('a-2', '80002'),
    voice('b-1', '80002', {
      view_condition_group_id: 'cd-obtain-card-00001-5-uniq-0001-00',
    }),
    voice('b-2', '00001', {
      view_condition_group_id: 'cd-obtain-card-00001-5-uniq-0001-00',
    }),
  ],
  Costume: [
    {
      asset_id: '00001-uniq-0001-00',
      character_id: 'chr-00001',
      id: 'cos-00001-uniq-0001-00',
      name_lang_id: 'cos',
      order: 1,
    },
  ],
  Emblem: [
    {
      asset_id: 'm_chr-best-score-rating-00001-500',
      id: 'emblem-chr-best_score_rating_00001-500',
      name_lang_id: 'emblem-score',
      order: 3,
    },
    {
      asset_id: 's_chr-character-level-00001-01',
      id: 'emblem-chr-character_level_00001-01',
      name_lang_id: 'emblem-rank',
      order: 9,
    },
    {
      asset_id: 'm_chr-membership-80001-02',
      id: 'emblem-chr-membership_80001-02',
      name_lang_id: 'emblem-medal',
      order: 1,
    },
    {
      asset_id: 'm_birthday-chr-00001-260305',
      id: 'emblem-birthday-chr-00001-260305',
      name_lang_id: 'emblem-birthday',
      order: 1,
    },
    {
      asset_id: 'm_birthday-chr-00001-270305',
      id: 'emblem-birthday-chr-00001-270305',
      name_lang_id: 'emblem-birthday',
      order: 2,
    },
  ],
  Item: [{ id: 'item-coin', name_lang_id: 'medal' }],
  LiveDialogueVoice: [
    {
      character_voice_ids: ['cv-b-1', 'cv-b-2'],
      id: 'dialogue-card',
      order: 1,
    },
    { character_voice_ids: ['cv-a-1', 'cv-a-2'], id: 'dialogue', order: 2 },
    { character_voice_ids: ['cv-a-1'], id: 'alone', order: 3 },
  ],
  Membership: [
    {
      character_coin_item_id: 'item-coin',
      character_ids: ['chr-00001', 'chr-80002'],
      shop_charge_item_subscription_shop_charge_item_id: 'membership',
      stamp_ids: ['stamp-chr-membership_join_80001-01'],
      thumbnail_asset_id: '80001',
    },
  ],
  MissionProgress: [
    {
      mission_id: 'mission-level',
      rewards: [
        { quantity: '1', resource_id: 'emblem-chr-character_level_00001-01' },
      ],
      threshold: '10',
    },
    {
      mission_id: 'mission-score',
      rewards: [{ resource_id: 'emblem-chr-best_score_rating_00001-500' }],
      threshold: '500',
    },
  ],
  ParkAccessory: [
    {
      character_id: 'chr-00001',
      id: 'park_accessory-01_chr-00001',
      name_lang_id: 'light',
      order: 1,
      park_character_shop_thumbnail_asset_id: 'acc-001-chr-00001',
    },
    { id: 'park_accessory-prop', name_lang_id: 'none', order: 9 },
  ],
  SdCostume: [
    {
      character_id: 'chr-00001',
      id: 'sdcos-00001-cmmn-0001-00',
      name_lang_id: 'sd',
      order: 1,
    },
  ],
  SdCostumeHairAccessory: ['fish', 'tophat'].map((name, order) => ({
    asset_id: `00000-${name}-0001-00`,
    character_id: 'chr-00001',
    id: `hair-${name}`,
    name_lang_id: name,
    order,
    thumbnail_asset_id: `${name}-chr-00001`,
  })),
  Stamp: ['membership_80001-01', 'membership_join_80001-01', 'cmn'].map(
    (name, order) => ({
      asset_id: `chr-${name.replaceAll('_', '-')}`,
      id: `stamp-chr-${name}`,
      name_lang_id: name,
      order,
    }),
  ),
};

/** Resolves like an index that has every file but the ones named here. */
function assets(missing: (rule: string, id: string) => boolean): AssetResolver {
  const names = new Set(rules.map((rule) => rule.name));
  return (rule, id, variant = 'default') => {
    assert.ok(names.has(rule), `${rule} is not an index rule`);
    return missing(rule, id) ? null : `${rule}/${id}/${variant}`;
  };
}

function build(resolve: AssetResolver) {
  const directory = mkdtempSync(join(tmpdir(), 'holodori-members-'));
  try {
    const write = (file: string, rows: unknown[]) => {
      mkdirSync(dirname(join(directory, file)), { recursive: true });
      writeFileSync(join(directory, file), JSON.stringify(rows));
    };
    for (const [name, rows] of Object.entries(tables))
      write(`tables/${name}.json`, rows);
    const texts = (rows: unknown[] | undefined, keys: string[]) =>
      (rows ?? []).flatMap((row) =>
        keys.flatMap((key) => {
          const id = (row as Record<string, string>)[key];
          return id ? [id] : [];
        }),
      );
    for (const locale of gameLocales)
      for (const name of Object.keys(tables))
        write(
          `languages/${locale}/Lang${name}.json`,
          texts(tables[name], ['name_lang_id', 'text_lang_id']).map((id) => ({
            id,
            text: `${locale} ${id}`,
          })),
        );
    const path = join(directory, 'master.sqlite');
    sqliteFromTables(directory, path);
    return withGameDatabase(
      (database) =>
        readMemberPages(database, {
          cards: [
            cardItem('card-00001-5-uniq-0001-00', {
              assetId: '00001-5-uniq-0001-00',
              characterId: 'chr-00001',
              name: text('カード', 'Card'),
            }),
          ],
          characters: [
            character('00001'),
            character('80002'),
            character('00003', { isPlayable: false }),
          ],
          resolve,
          songs: [],
        }),
      path,
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

const drawn = (rule: string) => rule === 'member-goods';
const pages = build(
  assets(
    (rule, id) =>
      // Only the member's own headwear is drawn on its package, and only
      // the Chinese version of the sticker differs from the Japanese.
      (drawn(rule) && id.startsWith('hair_shop_fish')) ||
      (id.includes('_lang-') && !id.endsWith('_lang-cht')),
  ),
);

test('every playable member gets pages that match their schemas', () => {
  assert.deepEqual([...pages.keys()], ['chr-00001', 'chr-80002']);
  for (const { pictures, profile, voices } of pages.values()) {
    payloadSchemas.MemberPictures.parse(pictures);
    payloadSchemas.MemberProfile.parse(profile);
    payloadSchemas.MemberVoices.parse(voices);
  }
});

test('the profile counts the cards and gives plain links', () => {
  const { profile } = pages.get('chr-00001')!;
  assert.equal(profile.cards, 1);
  assert.equal(profile.comment?.eng, 'Nyahello');
  assert.deepEqual(profile.links, {
    x: 'https://twitter.com/member',
    youtube: 'https://www.youtube.com/channel/UCx',
  });
  assert.equal(plainLink('javascript:alert(1)'), null);
  assert.equal(plainLink(''), null);
});

test('voices come by category and leave out those of a card', () => {
  const { voices } = pages.get('chr-00001')!;
  assert.deepEqual(
    voices.voices.map(({ category, id }) => [category, id]),
    [
      ['system', 'cv-sys-1'],
      ['system', 'cv-sys-2'],
      ['live', 'cv-live'],
    ],
  );
  assert.equal(voices.voices[0]!.audio, 'member-voice/vo_sys-1/default');
  assert.equal(voices.voices[0]!.text.eng, 'eng text-sys-1');
  assert.equal(voices.voices[0]!.textJa, 'jpn text-sys-1');
  assert.equal(voices.music, 'member-bgm/bgm_chr_profile_00001/aac');
});

test('exchanges are listed for both members, those of a card last', () => {
  for (const [id, partner] of [
    ['chr-00001', 'chr-80002'],
    ['chr-80002', 'chr-00001'],
  ] as const) {
    const [first, ...rest] = pages.get(id)!.voices.exchanges;
    assert.equal(rest.length, 0);
    assert.equal(first!.id, partner);
    assert.deepEqual(
      first!.exchanges.map((exchange) => [
        exchange.id,
        exchange.card?.id ?? null,
        exchange.lines.map((line) => line.characterId),
      ]),
      [
        ['dialogue', null, ['chr-00001', 'chr-80002']],
        [
          'dialogue-card',
          'card-00001-5-uniq-0001-00',
          ['chr-80002', 'chr-00001'],
        ],
      ],
    );
  }
});

test('pictures: titles by how they are earned, shared membership, languages', () => {
  const { pictures } = pages.get('chr-00001')!;
  assert.deepEqual(
    pictures.titles.map(({ group, size, value }) => [group, size, value]),
    [
      ['rank', 'small', 10],
      ['medal', 'medium', 2],
      ['score', 'medium', 500],
    ],
  );
  assert.deepEqual(
    pictures.birthdays.map((entry) => entry.date),
    ['2027-03-05', '2026-03-05'],
  );
  const { join, medal, trade } = pictures.stickers;
  assert.equal(medal?.eng, 'eng medal');
  assert.equal(trade.length, 1);
  assert.equal(join.length, 1);
  assert.equal(
    join[0]!.image.cht,
    'member-sticker/chr-membership-join-80001-01_lang-cht/default',
  );
  assert.equal(
    join[0]!.image.eng,
    'member-sticker/chr-membership-join-80001-01/default',
  );
  assert.equal(
    pictures.icons.find((icon) => icon.kind === 'medal')?.image,
    'member-coin/80001/default',
  );
  assert.equal(pictures.outfits.live[0]!.card?.id, 'card-00001-5-uniq-0001-00');
  assert.equal(
    pictures.outfits.park[0]!.thumbnail,
    'park-outfit/00001-cmmn-0001-00/thumb-256',
  );
  assert.deepEqual(
    pictures.goods.map(({ id, image, item }) => [id, image, item?.image]),
    [
      [
        'park_accessory-01_chr-00001',
        'member-goods/acc_shop_acc-001-chr-00001/default',
        undefined,
      ],
      [
        'hair-tophat',
        'member-goods/hair_shop_tophat-chr-00001/default',
        undefined,
      ],
      [
        'hair-fish',
        'park-headwear-pack/00000-fish-0001-00/default',
        'park-headwear/00000-fish-0001-00/default',
      ],
    ],
  );
  assert.equal(pictures.faces.length, 14);
});

test('without its files a member keeps their texts and has no pictures', () => {
  const { pictures, voices } = build(() => null).get('chr-00001')!;
  assert.equal(pictures.art, null);
  for (const list of [
    pictures.faces,
    pictures.goods,
    pictures.icons,
    pictures.birthdays,
    pictures.titles,
    pictures.stickers.join,
    pictures.outfits.live,
  ])
    assert.deepEqual(list, []);
  assert.equal(voices.voices.length, 3);
  assert.equal(voices.voices[0]!.audio, null);
  assert.equal(voices.music, null);
});
