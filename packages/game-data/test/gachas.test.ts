import type { S3Client } from '@holodori/core';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type GachaData, readGachaRevision, readGachas } from '../src/index.ts';
import { cardObtain, sortGachas } from '../src/model/gachas.ts';
import { text } from './fixtures.ts';

const gacha = (id: string, overrides: Partial<GachaData> = {}): GachaData => ({
  cardIds: [],
  endAt: '2026-10-10T00:00:00.000Z',
  id,
  name: text(id),
  pickupCardIds: [],
  startAt: '2026-10-01T00:00:00.000Z',
  ...overrides,
});

test('gachas are newest first with the permanent ones last', () => {
  const sorted = sortGachas([
    gacha('permanent', { endAt: null, startAt: null }),
    gacha('october'),
    gacha('november', { startAt: '2026-11-01T00:00:00.000Z' }),
  ]);
  assert.deepEqual(
    sorted.map(({ id }) => id),
    ['november', 'october', 'permanent'],
  );
});

test('a card is obtained from the gachas that feature it and the permanent pools', () => {
  const gachas = [
    gacha('featured', { cardIds: ['a', 'b'], pickupCardIds: ['a'] }),
    gacha('pool-only', { cardIds: ['a', 'b'] }),
    gacha('selection', { cardIds: null }),
    gacha('permanent', { cardIds: ['a'], endAt: null, startAt: null }),
  ];
  assert.deepEqual(
    cardObtain(gachas, 'a').gachas.map(({ id, pickup }) => [id, pickup]),
    [
      ['featured', true],
      ['permanent', false],
    ],
  );
  // In limited pools only: no archived gacha is held for the card.
  assert.deepEqual(cardObtain(gachas, 'b'), { gachas: [] });
});

test('reads the gachas of the archive in every game locale', async () => {
  const files: Record<string, unknown> = {
    'archive/gachas/g-1/metadata.json': {
      cardIds: ['a'],
      endTime: '0',
      gachaId: 'g-1',
      pickupCardIds: null,
      startTime: '0',
    },
    'archive/gachas/g-2/metadata.json': {
      cardIds: null,
      endTime: '1791590399000',
      gachaId: 'g-2',
      pickupCardIds: ['a'],
      startTime: '1790726400000',
    },
    'archive/index.json': { knownGachaIds: ['g-1', 'g-2'] },
  };
  const s3 = {
    async get(bucket: string, key: string) {
      assert.equal(bucket, 'pipeline');
      const name = /\/(g-\d)\/(\w+)\.json$/.exec(key);
      const body =
        files[key] ?? (name ? { name: `${name[1]} ${name[2]}` } : undefined);
      return body === undefined
        ? undefined
        : {
            body: new TextEncoder().encode(JSON.stringify(body)),
            contentType: 'application/json',
            etag: undefined,
          };
    },
  } as S3Client;
  const gachas = await readGachas({ bucket: 'pipeline', s3 });
  assert.deepEqual(
    gachas.map(({ name, ...rest }) => ({ ...rest, name: name.cht })),
    [
      {
        cardIds: null,
        endAt: '2026-10-09T23:59:59.000Z',
        id: 'g-2',
        name: 'g-2 cht',
        pickupCardIds: ['a'],
        startAt: '2026-09-30T00:00:00.000Z',
      },
      {
        cardIds: ['a'],
        endAt: null,
        id: 'g-1',
        name: 'g-1 cht',
        pickupCardIds: [],
        startAt: null,
      },
    ],
  );
  delete files['archive/index.json'];
  await assert.rejects(
    readGachas({ bucket: 'pipeline', s3 }),
    /archive\/index\.json is missing/,
  );
});

test('reads the gacha revision the archive step recorded', async () => {
  const objects = new Map([
    [
      'pipeline/archive/state.json',
      JSON.stringify({ collectedAt: 'x', gachaRevision: 'abcdef012345' }),
    ],
  ]);
  const s3 = {
    async get(bucket: string, key: string) {
      const body = objects.get(`${bucket}/${key}`);
      return body === undefined
        ? undefined
        : {
            body: new TextEncoder().encode(body),
            contentType: 'application/json',
            etag: undefined,
          };
    },
  } as S3Client;
  assert.equal(
    await readGachaRevision({ bucket: 'pipeline', s3 }),
    'abcdef012345',
  );
  objects.clear();
  await assert.rejects(
    readGachaRevision({ bucket: 'pipeline', s3 }),
    /archive\/state\.json is missing/,
  );
});
