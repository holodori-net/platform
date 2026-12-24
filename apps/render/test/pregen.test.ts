import type { ShareImage } from '@holodori/og/share-image';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fixedImages, pregen } from '../src/pregen.ts';

test('the fixed images are every list, card, playable member and released song', async () => {
  const api = async <T>(path: string): Promise<T> =>
    ({
      '/cards': { cards: [{ id: 'card-1' }, { id: 'card-2' }] },
      '/members': {
        members: [{ id: 'chr-1' }, { id: 'chr-2', isPlayable: false }],
      },
      '/music': {
        music: [
          { atLaunch: true, id: 'm1', order: 1, releasedAt: null },
          {
            atLaunch: false,
            id: 'm2',
            order: 2,
            releasedAt: '2099-01-01T00:00:00Z',
          },
        ],
      },
    })[path] as T;
  const images = await fixedImages(api, Date.parse('2026-12-17T00:00:00Z'));
  // 3 site images, and per site × game (18): cards, members, music, one
  // song, two cards and one member.
  assert.equal(images.length, 3 + 18 * 7);
  assert.deepEqual(
    images.filter(
      (image) => 'game' in image && image.game === 'jpn' && image.site === 'ja',
    ),
    [
      { game: 'jpn', kind: 'cards', site: 'ja' },
      { game: 'jpn', kind: 'members', site: 'ja' },
      { game: 'jpn', kind: 'music', latest: 'm1', site: 'ja' },
      { game: 'jpn', id: 'm1', kind: 'song', site: 'ja' },
      { game: 'jpn', id: 'card-1', kind: 'card', site: 'ja' },
      { game: 'jpn', id: 'card-2', kind: 'card', site: 'ja' },
      { game: 'jpn', id: 'chr-1', kind: 'member', site: 'ja' },
    ],
  );
});

test('pregen counts what it drew, what was there and what failed', async () => {
  const images: ShareImage[] = [
    { kind: 'site', site: 'ja' },
    { kind: 'site', site: 'en' },
    { kind: 'site', site: 'zh-TW' },
  ];
  const { keys, summary } = await pregen(
    {
      log: () => undefined,
      prepare: async (image) => {
        if (image.kind === 'site' && image.site === 'en')
          throw new Error('boom');
        return {
          key: image.kind === 'site' ? `key-${image.site}` : '',
          source:
            image.kind === 'site' && image.site === 'ja' ? 'drawn' : 'store',
        };
      },
    },
    { images, masterVersion: 'mv', workers: 2 },
  );
  assert.deepEqual(keys, ['key-ja', 'key-zh-TW']);
  assert.equal(summary.drawn, 1);
  assert.equal(summary.existing, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.images, 3);
});
