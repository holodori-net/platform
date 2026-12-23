import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  type AssetResolver,
  cardArtwork,
  type CardImages,
  cardImages,
  cardMedia,
  cardVoice,
  costumeImages,
  keepImages,
  memberImages,
  noAssets,
  skillEffectIcons,
  themeImages,
} from '../src/model/assets.ts';
import { memberPictures } from '../src/model/member-assets.ts';

/** A resolver that answers every lookup with `{rule}/{id}/{variant}`. */
const echo: AssetResolver = (rule, id, variant = 'default') =>
  `${rule}/${id}/${variant}`;

test('card images are looked up by rule, card asset id and variant', () => {
  assert.deepEqual(cardImages(echo, '00001-5-uniq-0001-00'), {
    full: 'card-full/00001-5-uniq-0001-00/default',
    thumbnail: 'card-full/00001-5-uniq-0001-00/thumb-640',
    vertical: 'card-vertical/00001-5-uniq-0001-00/default',
  });
  assert.deepEqual(cardImages(echo, null), {
    full: null,
    thumbnail: null,
    vertical: null,
  });
  assert.deepEqual(cardImages(noAssets, 'x'), {
    full: null,
    thumbnail: null,
    vertical: null,
  });
});

test('member, theme and costume images', () => {
  assert.deepEqual(memberImages(echo, '00001'), {
    icon: 'member-icon/normal_00001/default',
    keyChain: 'member-key/chain_00001/default',
    keyRing: 'member-key/ring_00001/default',
    keyWiring: 'member-key/wiring_00001/default',
    motif: 'member-motif/main_00001/default',
    motifIcon: 'member-motif/icon_default_main_00001/default',
  });
  const icon = (variant: string) => `member-card-thumb/00001/${variant}`;
  assert.deepEqual(themeImages(echo, '00001'), {
    avatar: 'member-icon/normal_00001/default',
    icon32: icon('icon-32'),
    icon192: icon('icon-192'),
    icon512: icon('icon-512'),
    iconApple: icon('icon-apple-180'),
    iconLogo: icon('icon-logo-64'),
    iconMaskable192: icon('icon-maskable-192'),
    iconMaskable512: icon('icon-maskable-512'),
    logo: icon('default'),
    motifLight: 'member-motif/icon_light_main_00001/default',
    motifMain: 'member-motif/icon_default_main_00001/default',
  });
  assert.equal(themeImages(echo, null).logo, null);
  assert.equal(themeImages(echo, null).icon192, null);
  assert.deepEqual(costumeImages(echo, 'cos-1'), {
    thumbnail: 'live-outfit/cos-1/default',
  });
});

test('skill effect icons list only the types that have an exported icon', () => {
  assert.deepEqual(
    skillEffectIcons((rule, id) =>
      rule === 'skill-icon' && id === 'passive_lifeup'
        ? 'objects/aa/x.webp'
        : null,
    ),
    { active: {}, passive: { 9: 'objects/aa/x.webp' } },
  );
  assert.equal(Object.keys(skillEffectIcons(echo).active).length, 10);
});

test('an image the revision no longer has keeps its earlier path', () => {
  assert.deepEqual(
    keepImages<CardImages>(
      { full: 'new', thumbnail: null, vertical: null },
      { full: 'old', thumbnail: 'old-thumb' },
    ),
    { full: 'new', thumbnail: 'old-thumb', vertical: null },
  );
});

test('a card’s movies and voice line resolve by their rules', () => {
  assert.deepEqual(cardMedia(echo, '00015-5-uniq-0120-00', 'vo_card_x'), {
    movieFull0: 'card-movie/full_0_00015-5-uniq-0120-00/default',
    movieFull1: 'card-movie/full_1_00015-5-uniq-0120-00/default',
    movieSign: 'card-movie/sign_00015-5-uniq-0120-00/default',
    voice: 'card-voice/vo_card_x/default',
  });
  assert.deepEqual(cardMedia(echo, null, null), {
    movieFull0: null,
    movieFull1: null,
    movieSign: null,
    voice: null,
  });
  assert.equal(cardMedia(noAssets, 'a', 'b').voice, null);
});

// The index rules of the tools' export rules (`packages/assets/rules.json` in
// the tools repository), copied here: update the copy with the rules.
test('every lookup names an index rule of the export rules', async () => {
  const { rules } = JSON.parse(
    await readFile(
      new URL('fixtures/asset-index-rules.json', import.meta.url),
      'utf8',
    ),
  ) as {
    rules: {
      animation?: object;
      index?: true;
      name: string;
      objects?: string;
      pattern: string;
      source?: string;
    }[];
  };
  const lookups: [string, string][] = [];
  const record: AssetResolver = (rule, id) => {
    lookups.push([rule, id]);
    return null;
  };
  cardImages(record, '00001-5-uniq-0001-00');
  costumeImages(record, '00001-cmmn-0000-00');
  memberImages(record, '00001');
  themeImages(record, '00001');
  skillEffectIcons(record);
  cardMedia(
    record,
    '00001-5-uniq-0001-00',
    'vo_card_cmn_00001_00001-5-uniq-0001-00_situation',
  );
  cardVoice(record, 'vo_live_dial_card_00001_00001-5-uniq-0001-00_myself');
  memberPictures(record, '00001', '80001');
  const artwork = cardArtwork(record);
  assert.equal(Object.keys(artwork).length, 17);
  for (const [name, id] of lookups) {
    const rule = rules.find((item) => item.name === name);
    assert.ok(rule?.index, `${name} is not an index rule`);
    if (rule.source === 'apk')
      assert.ok(
        new RegExp(rule.objects!).test(rule.animation ? `${id}_0` : id),
        `${name} does not export ${id}`,
      );
    else assert.match(rule.pattern, /\(\?<id>/, `${name} has no id group`);
  }
});
