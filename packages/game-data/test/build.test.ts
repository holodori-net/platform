import type { S3Client } from '@holodori/core';

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

import {
  buildFromSqlite,
  type DataBuildDeps,
  DataValidationError,
  type Meta,
  payloadSchemas,
  replayHistory,
  type ReplaySource,
  runDataBuild,
} from '../src/index.ts';
import { applyCardHistory } from '../src/model/cards/history.ts';
import { cardDetail, cardItem, cardList, text } from './fixtures.ts';

const mv = 'f3183ebf';
const done = (key: string) =>
  JSON.stringify({ key, runId: 'run-0', schemaVersion: 3 });

function memoryS3(objects: Map<string, string>): S3Client {
  return {
    async delete(bucket, key) {
      objects.delete(`${bucket}/${key}`);
    },
    async get(bucket, key) {
      const body = objects.get(`${bucket}/${key}`);
      return body === undefined
        ? undefined
        : {
            body: new TextEncoder().encode(body),
            contentType: 'application/json',
            etag: undefined,
          };
    },
    async has(bucket, key) {
      return objects.has(`${bucket}/${key}`);
    },
    async *list() {},
    async put(bucket, key, body) {
      objects.set(
        `${bucket}/${key}`,
        typeof body === 'string' ? body : new TextDecoder().decode(body),
      );
    },
  };
}

function meta(masterVersion: string, cards: number): Meta {
  return {
    assetRevision: null,
    builtAt: '2026-12-14T00:00:00.000Z',
    counts: { cards, groups: 1, members: 1 },
    gameLocales: ['jpn'],
    masterVersion,
    schemaVersion: 1,
    versionCode: 100,
  };
}

const index = JSON.stringify({
  revisionId: '100-7',
  rules: { 'card-full': { 'art-a': { default: 'objects/aa/full.webp' } } },
  schemaVersion: 2,
});

function fakeDeps(options: {
  cardIds?: ((masterVersion: string) => string[]) | string[];
  cards?: number;
  objects?: Record<string, string>;
  songIds?: (masterVersion: string) => string[];
}) {
  const objects = new Map(
    Object.entries({
      [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
      [`pipeline/master/${mv}/manifest.json`]: JSON.stringify({
        app: { versionCode: 100 },
        masterVersion: mv,
      }),
      [`pipeline/master/${mv}/master.sqlite`]: 'sqlite',
      'pipeline/assets/100-7/index.json': index,
      'pipeline/assets/100-8/index.json': index,
      'pipeline/assets/latest.json': JSON.stringify({ revisionId: '100-7' }),
      ...options.objects,
    }),
  );
  const builds: { assetRevision: null | string; path: string }[] = [];
  const deps: DataBuildDeps = {
    bucket: 'pipeline',
    async build(path, context) {
      builds.push({ assetRevision: context.assetRevision, path });
      const envelope = {
        masterVersion: context.masterVersion,
        schemaVersion: 3,
      };
      const ids =
        typeof options.cardIds === 'function'
          ? options.cardIds(context.masterVersion)
          : (options.cardIds ?? []);
      const cards = ids.map((id) => cardItem(id));
      const { carried, list } = applyCardHistory(
        cardList(cards),
        context.history,
        context,
      );
      const files = new Map<string, unknown>([
        [`data/${context.masterVersion}/cards.json`, { ...envelope, ...list }],
        ...list.cards
          .filter((card) => !carried.includes(card.id))
          .map((card): [string, unknown] => [
            `data/${context.masterVersion}/cards/${card.id}.json`,
            { ...envelope, ...cardDetail(card) },
          ]),
      ]);
      const songs = (options.songIds?.(context.masterVersion) ?? []).map(
        (id) => ({ id }),
      );
      const m = {
        ...meta(
          context.masterVersion,
          options.cards ??
            (typeof options.cardIds === 'function' ? list.cards.length : 3),
        ),
        assetRevision: context.assetRevision,
        builtAt: context.builtAt,
      };
      m.counts.music = songs.length;
      files.set(`data/${context.masterVersion}/meta.json`, m);
      files.set(`data/${context.masterVersion}/music.json`, {
        ...envelope,
        music: songs,
      });
      return { carried, files, meta: m };
    },
    log: () => {},
    now: () => new Date('2026-12-14T01:00:00.000Z'),
    s3: memoryS3(objects),
  };
  return { builds, deps, objects };
}

const read = (objects: Map<string, string>, key: string) =>
  JSON.parse(objects.get(`pipeline/${key}`) ?? 'null') as Record<
    string,
    unknown
  >;

test('builds, uploads and makes the version live', async () => {
  const { builds, deps, objects } = fakeDeps({});
  const result = await runDataBuild(deps, { masterVersion: mv });
  assert.equal(result.skipped, false);
  assert.equal(builds.length, 1);
  assert.equal(builds[0]?.assetRevision, '100-7');
  assert.ok(objects.has(`pipeline/data/${mv}/cards.json`));
  assert.deepEqual(read(objects, 'data/current.json'), {
    assetRevision: '100-7',
    builtAt: '2026-12-14T01:00:00.000Z',
    masterVersion: mv,
    previous: null,
    schemaVersion: 19,
    versionCode: 100,
  });
  assert.deepEqual(read(objects, 'data/versions.json'), {
    schemaVersion: 19,
    versions: [
      {
        assetRevision: '100-7',
        builtAt: '2026-12-14T01:00:00.000Z',
        cards: 3,
        changes: null,
        masterVersion: mv,
        music: 0,
        versionCode: 100,
      },
    ],
  });
  assert.equal(read(objects, `data/${mv}/_done.json`).key, `${mv}@100-7@19`);
});

test('an asset revision exported again builds the data again', async () => {
  const marker = 'pipeline/assets/100-7/_done.json';
  const { builds, deps, objects } = fakeDeps({
    objects: { [marker]: done('100-7@1@raaaaaaaa') },
  });
  await runDataBuild(deps, { masterVersion: mv });
  assert.equal(
    read(objects, `data/${mv}/_done.json`).key,
    `${mv}@100-7@1@raaaaaaaa@19`,
  );
  assert.equal((await runDataBuild(deps, { masterVersion: mv })).skipped, true);
  objects.set(marker, done('100-7@1@rbbbbbbbb'));
  assert.equal(
    (await runDataBuild(deps, { masterVersion: mv })).skipped,
    false,
  );
  assert.equal(builds.length, 2);
});

test('a second run with the same inputs is skipped', async () => {
  const { builds, deps } = fakeDeps({});
  await runDataBuild(deps, { masterVersion: mv });
  const again = await runDataBuild(deps, { masterVersion: mv });
  assert.equal(again.skipped, true);
  assert.equal(builds.length, 1);
});

test('a new asset revision rebuilds the same master version', async () => {
  const { builds, deps } = fakeDeps({});
  await runDataBuild(deps, { masterVersion: mv });
  const result = await runDataBuild(deps, {
    assetRevision: '100-8',
    masterVersion: mv,
  });
  assert.equal(result.skipped, false);
  assert.equal(builds.length, 2);
});

test('without an asset revision the data has no asset revision', async () => {
  const { deps, objects } = fakeDeps({});
  objects.delete('pipeline/assets/latest.json');
  const result = await runDataBuild(deps, { masterVersion: mv });
  assert.equal(result.skipped, false);
  assert.equal(read(objects, 'data/current.json').assetRevision, null);
});

test('a dropping card count stops before anything goes live', async () => {
  const { deps, objects } = fakeDeps({
    cards: 2,
    objects: {
      'pipeline/data/current.json': JSON.stringify({
        assetRevision: null,
        builtAt: '2026-12-13T00:00:00.000Z',
        masterVersion: 'old',
        previous: null,
        schemaVersion: 1,
        versionCode: 99,
      }),
      'pipeline/data/old/meta.json': JSON.stringify(meta('old', 3)),
    },
  });
  await assert.rejects(
    runDataBuild(deps, { masterVersion: mv }),
    DataValidationError,
  );
  assert.equal(read(objects, 'data/current.json').masterVersion, 'old');
  assert.ok(!objects.has(`pipeline/data/${mv}/cards.json`));
  assert.ok(!objects.has(`pipeline/data/${mv}/_done.json`));
});

test('a new version records the previous one', async () => {
  const { deps, objects } = fakeDeps({
    objects: {
      'pipeline/data/current.json': JSON.stringify({
        assetRevision: null,
        builtAt: '2026-12-13T00:00:00.000Z',
        masterVersion: 'old',
        previous: null,
        schemaVersion: 1,
        versionCode: 99,
      }),
      'pipeline/data/old/meta.json': JSON.stringify(meta('old', 3)),
    },
  });
  await runDataBuild(deps, { masterVersion: mv });
  assert.equal(read(objects, 'data/current.json').previous, 'old');
});

test('rebuilding an older version does not roll the live version back', async () => {
  const { deps, objects } = fakeDeps({
    objects: {
      'pipeline/data/current.json': JSON.stringify({
        assetRevision: null,
        builtAt: '2026-12-15T00:00:00.000Z',
        masterVersion: 'newer',
        previous: mv,
        schemaVersion: 1,
        versionCode: 101,
      }),
      'pipeline/data/newer/meta.json': JSON.stringify(meta('newer', 3)),
      'pipeline/data/versions.json': JSON.stringify({
        schemaVersion: 1,
        versions: [
          {
            assetRevision: null,
            builtAt: '2026-12-15T00:00:00.000Z',
            cards: 3,
            masterVersion: 'newer',
            versionCode: 101,
          },
          {
            assetRevision: null,
            builtAt: '2026-12-14T00:00:00.000Z',
            cards: 3,
            masterVersion: mv,
            versionCode: 100,
          },
        ],
      }),
    },
  });
  await runDataBuild(deps, { masterVersion: mv });
  assert.equal(read(objects, 'data/current.json').masterVersion, 'newer');
});

const live = (masterVersion: string, builtAt: string) =>
  JSON.stringify({
    assetRevision: null,
    builtAt,
    masterVersion,
    previous: null,
    schemaVersion: 3,
    versionCode: 99,
  });

/** The files of a live version `old` with the cards `a` and `b`. */
function oldVersion(format: 1 | 2) {
  const cards = [cardItem('a'), cardItem('b')];
  const envelope = { masterVersion: 'old', schemaVersion: format };
  // Files of format 1 have none of the fields format 2 added.
  const strip = (value: object) =>
    format === 2
      ? value
      : (JSON.parse(
          JSON.stringify(value, (key, item: unknown) =>
            [
              'addedAt',
              'lastSeen',
              'removedAt',
              'skillText',
              'skillTexts',
            ].includes(key)
              ? undefined
              : item,
          ),
        ) as object);
  return {
    'pipeline/data/current.json': live('old', '2026-12-10T00:00:00.000Z'),
    'pipeline/data/old/cards.json': JSON.stringify({
      ...envelope,
      ...strip(cardList(cards)),
    }),
    'pipeline/data/old/cards/a.json': JSON.stringify({
      ...envelope,
      ...strip(cardDetail(cards[0]!)),
    }),
    'pipeline/data/old/cards/b.json': JSON.stringify({
      ...envelope,
      ...strip(cardDetail(cards[1]!)),
    }),
    'pipeline/data/old/meta.json': JSON.stringify({
      ...meta('old', 2),
      builtAt: '2026-12-10T00:00:00.000Z',
      schemaVersion: format,
    }),
  };
}

for (const format of [1, 2] as const)
  test(`a new version dates new cards and keeps removed ones (live format ${format})`, async () => {
    const { deps, objects } = fakeDeps({
      cardIds: ['a', 'c'],
      objects: oldVersion(format),
    });
    await runDataBuild(deps, { masterVersion: mv });
    const now = '2026-12-14T01:00:00.000Z';
    const list = read(objects, `data/${mv}/cards.json`) as unknown as {
      cards: { addedAt: null | string; id: string; removedAt: null | string }[];
    };
    assert.deepEqual(
      list.cards.map((card) => [card.id, card.addedAt, card.removedAt]),
      [
        ['a', null, null],
        ['c', now, null],
        ['b', null, now],
      ],
    );
    const removed = read(objects, `data/${mv}/cards/b.json`);
    assert.equal(removed.masterVersion, mv);
    assert.equal(removed.schemaVersion, 19);
    assert.deepEqual(removed.lastSeen, {
      builtAt: '2026-12-10T00:00:00.000Z',
      masterVersion: 'old',
    });
    assert.equal((removed.card as { removedAt: string }).removedAt, now);
    assert.deepEqual(
      payloadSchemas.CardDetail.parse({
        ...removed,
        masterVersion: undefined,
        schemaVersion: undefined,
      }).card.id,
      'b',
    );
    assert.equal(read(objects, `data/${mv}/cards/a.json`).lastSeen, null);
    const versions = read(objects, 'data/versions.json') as unknown as {
      versions: { changes: unknown; masterVersion: string }[];
    };
    assert.deepEqual(versions.versions[0], {
      ...versions.versions[0],
      changes: {
        cards: { added: ['c'], changed: [], removed: ['b'] },
        // The live version was built before the music files.
        music: null,
      },
      masterVersion: mv,
    });
  });

test('a rebuild carries its own dates and removed cards on', async () => {
  const { deps, objects } = fakeDeps({
    cardIds: ['a', 'c'],
    objects: oldVersion(2),
  });
  await runDataBuild(deps, { masterVersion: mv });
  const first = read(objects, `data/${mv}/cards.json`);
  const removed = read(objects, `data/${mv}/cards/b.json`);
  deps.now = () => new Date('2026-12-16T00:00:00.000Z');
  const again = await runDataBuild(deps, {
    assetRevision: '100-8',
    masterVersion: mv,
  });
  assert.equal(again.skipped, false);
  assert.deepEqual(read(objects, `data/${mv}/cards.json`), first);
  assert.deepEqual(read(objects, `data/${mv}/cards/b.json`), removed);
  // The rebuild is compared with its own earlier build, which says nothing
  // new: the changes that build recorded stay.
  const versions = read(objects, 'data/versions.json') as unknown as {
    versions: { assetRevision: string; changes: unknown }[];
  };
  assert.equal(versions.versions[0]?.assetRevision, '100-8');
  assert.deepEqual(versions.versions[0]?.changes, {
    cards: { added: ['c'], changed: [], removed: ['b'] },
    music: null,
  });
});

test('a new version is compared with the stored files of the live one', async () => {
  const { deps, objects } = fakeDeps({
    cardIds: ['a', 'b'],
    objects: {
      'pipeline/master/next/_done.json': done('next@100@1'),
      'pipeline/master/next/manifest.json': JSON.stringify({
        app: { versionCode: 101 },
        masterVersion: 'next',
      }),
      'pipeline/master/next/master.sqlite': 'sqlite',
    },
    songIds: (masterVersion) =>
      masterVersion === mv ? ['s1', 's2'] : ['s2', 's3'],
  });
  await runDataBuild(deps, { masterVersion: mv });
  await runDataBuild(deps, { masterVersion: 'next' });
  const { versions } = read(objects, 'data/versions.json') as unknown as {
    versions: { changes: unknown; masterVersion: string }[];
  };
  assert.equal(versions[0]?.masterVersion, 'next');
  assert.deepEqual(versions[0]?.changes, {
    cards: { added: [], changed: [], removed: [] },
    music: { added: ['s3'], removed: ['s1'] },
  });
});

test('an older version built again is not compared with the live one', async () => {
  const { deps, objects } = fakeDeps({
    cardIds: ['a'],
    objects: {
      ...oldVersion(2),
      'pipeline/data/versions.json': JSON.stringify({
        schemaVersion: 3,
        versions: ['old', mv].map((masterVersion) => ({
          assetRevision: null,
          builtAt: '2026-12-10T00:00:00.000Z',
          cards: 2,
          masterVersion,
          versionCode: 99,
        })),
      }),
    },
  });
  await runDataBuild(deps, { masterVersion: mv });
  const list = read(objects, `data/${mv}/cards.json`) as unknown as {
    cards: { addedAt: null | string; id: string }[];
  };
  assert.deepEqual(
    list.cards.map((card) => [card.id, card.addedAt]),
    [['a', null]],
  );
  assert.equal(read(objects, 'data/current.json').masterVersion, 'old');
});

/** A source of three earlier versions and the live one, a month apart. */
function pastVersions(): ReplaySource {
  const versions = ['v1', 'v2', 'v3', mv].map((masterVersion, index) => ({
    firstSeenAt: `2026-0${index + 1}-01T00:00:00.000Z`,
    masterVersion,
    revision: `sha-${masterVersion}`,
  }));
  return {
    materialize: async (version) => ({
      path: version.revision,
      versionCode: 90,
    }),
    versions: async () => versions,
  };
}
const pastCards = (masterVersion: string) =>
  ({
    [mv]: ['b', 'c', 'd'],
    v1: ['a', 'b'],
    v2: ['a', 'b', 'c'],
    v3: ['b', 'c'],
  })[masterVersion] ?? [];
const pastSongs = (masterVersion: string) =>
  masterVersion === mv ? ['s1', 's2'] : ['s1'];

test('replaying the earlier versions dates the cards and lists every version', async () => {
  const { builds, deps, objects } = fakeDeps({
    cardIds: pastCards,
    songIds: pastSongs,
  });
  // The live version was built before without any history.
  await runDataBuild(deps, { masterVersion: mv });
  const replayed = await replayHistory(
    { build: deps.build, log: deps.log, source: pastVersions() },
    mv,
  );
  const result = await runDataBuild(deps, { masterVersion: mv, replayed });
  assert.equal(result.skipped, false);
  assert.deepEqual(builds.map((build) => build.path).slice(1, 4), [
    'sha-v1',
    'sha-v2',
    'sha-v3',
  ]);

  const list = payloadSchemas.CardList.parse(
    read(objects, `data/${mv}/cards.json`),
  );
  assert.deepEqual(
    Object.fromEntries(
      list.cards.map((card) => [card.id, [card.addedAt, card.removedAt]]),
    ),
    {
      a: [null, '2026-03-01T00:00:00.000Z'],
      b: [null, null],
      c: ['2026-02-01T00:00:00.000Z', null],
      d: ['2026-04-01T00:00:00.000Z', null],
    },
  );
  const removed = payloadSchemas.CardDetail.parse(
    read(objects, `data/${mv}/cards/a.json`),
  );
  assert.deepEqual(removed.lastSeen, {
    builtAt: '2026-02-01T00:00:00.000Z',
    masterVersion: 'v2',
  });
  assert.equal(removed.card.removedAt, '2026-03-01T00:00:00.000Z');

  const { versions } = read(objects, 'data/versions.json') as {
    versions: Record<string, unknown>[];
  };
  assert.deepEqual(
    versions.map((entry) => [
      entry.masterVersion,
      entry.builtAt,
      entry.assetRevision,
      entry.cards,
      entry.changes,
      entry.music,
    ]),
    [
      [
        mv,
        '2026-04-01T00:00:00.000Z',
        '100-7',
        4,
        {
          cards: { added: ['d'], changed: [], removed: [] },
          music: { added: ['s2'], removed: [] },
        },
        2,
      ],
      [
        'v3',
        '2026-03-01T00:00:00.000Z',
        null,
        3,
        {
          cards: { added: [], changed: [], removed: ['a'] },
          music: { added: [], removed: [] },
        },
        1,
      ],
      [
        'v2',
        '2026-02-01T00:00:00.000Z',
        null,
        3,
        {
          cards: { added: ['c'], changed: [], removed: [] },
          music: { added: [], removed: [] },
        },
        1,
      ],
      ['v1', '2026-01-01T00:00:00.000Z', null, 2, null, 1],
    ],
  );
  assert.equal(
    read(objects, 'data/current.json').builtAt,
    '2026-04-01T00:00:00.000Z',
  );
  assert.equal(read(objects, `data/${mv}/_done.json`).key, `${mv}@100-7@19`);

  // An ordinary rebuild afterwards keeps what the replay worked out.
  await runDataBuild(deps, { assetRevision: '100-8', masterVersion: mv });
  const rebuilt = payloadSchemas.CardList.parse(
    read(objects, `data/${mv}/cards.json`),
  );
  assert.deepEqual(rebuilt.cards, list.cards);
  const after = read(objects, 'data/versions.json') as {
    versions: { changes: unknown; masterVersion: string }[];
  };
  assert.equal(after.versions.length, 5);
  assert.deepEqual(after.versions[0]?.changes, {
    cards: { added: ['d'], changed: [], removed: [] },
    music: { added: ['s2'], removed: [] },
  });
});

test('a version the source does not have follows every version it has', async () => {
  const { deps } = fakeDeps({ cardIds: pastCards });
  const replayed = await replayHistory(
    { build: deps.build, log: deps.log, source: pastVersions() },
    'unknown',
  );
  assert.equal(replayed.builtAt, undefined);
  assert.equal(replayed.baseline?.masterVersion, mv);
  assert.equal(replayed.versions.length, 4);
});

test('history is only replayed for the live version', async () => {
  const { deps } = fakeDeps({
    cardIds: pastCards,
    objects: {
      'pipeline/data/current.json': live('newer', '2026-12-10T00:00:00.000Z'),
    },
  });
  const replayed = await replayHistory(
    { build: deps.build, log: deps.log, source: pastVersions() },
    mv,
  );
  await assert.rejects(
    runDataBuild(deps, { masterVersion: mv, replayed }),
    /only be replayed for the live version/,
  );
});

test('the build reads the gachas, and keeps the live ones when the archive is down', async () => {
  const { deps, objects } = fakeDeps({});
  const seen: unknown[] = [];
  const build = deps.build;
  deps.build = async (path, context) => {
    seen.push(context.gachas);
    const built = await build(path, context);
    built.files.set(`data/${context.masterVersion}/gachas.json`, {
      gachas: context.gachas ?? [],
      masterVersion: context.masterVersion,
      schemaVersion: 19,
    });
    return built;
  };
  const gachas = [
    {
      cardIds: null,
      endAt: null,
      id: 'g-1',
      name: text('ガチャ', 'Gacha'),
      pickupCardIds: [],
      startAt: null,
    },
  ];
  deps.gachas = async () => gachas;
  const first = await runDataBuild(deps, {
    gachaRevision: 'aaaa',
    masterVersion: mv,
  });
  assert.equal(first.key, `${mv}@100-7@19@gaaaa`);
  assert.equal(read(objects, `data/${mv}/_done.json`).key, first.key);
  // The same gacha list is up to date; another one builds again.
  assert.equal(
    (await runDataBuild(deps, { gachaRevision: 'aaaa', masterVersion: mv }))
      .skipped,
    true,
  );
  deps.gachas = async () => {
    throw new Error('archive is down');
  };
  const second = await runDataBuild(deps, {
    gachaRevision: 'bbbb',
    masterVersion: mv,
  });
  assert.equal(second.skipped, false);
  assert.deepEqual(seen, [gachas, gachas]);
});

test('the build resolves images through the index of the asset revision', async () => {
  const { deps } = fakeDeps({});
  const resolved: (null | string)[] = [];
  const build = deps.build;
  deps.build = (path, context) => {
    resolved.push(
      context.assets?.('card-full', 'art-a') ?? null,
      context.assets?.('card-full', 'art-a', 'thumb-640') ?? null,
      context.assets?.('card-full', 'unknown') ?? null,
    );
    assert.throws(
      () => context.assets?.('no-such-rule', 'art-a'),
      /asset rule no-such-rule is not in assets\/100-7\/index\.json/,
    );
    return build(path, context);
  };
  await runDataBuild(deps, { masterVersion: mv });
  assert.deepEqual(resolved, ['objects/aa/full.webp', null, null]);
});

test('an asset revision without an index stops the build', async () => {
  const { deps, objects } = fakeDeps({});
  await assert.rejects(
    runDataBuild(deps, { assetRevision: '100-9', masterVersion: mv }),
    /assets\/100-9\/index\.json is missing/,
  );
  assert.equal(objects.has('pipeline/data/current.json'), false);
});

test('an unfinished master is an error', async () => {
  const { deps, objects } = fakeDeps({});
  objects.delete(`pipeline/master/${mv}/_done.json`);
  await assert.rejects(
    runDataBuild(deps, { masterVersion: mv }),
    /master is not finished/,
  );
});

// The real master database, when one is at hand (HOLODORI_MASTER_SQLITE).
const sqlite = process.env.HOLODORI_MASTER_SQLITE;
test(
  'builds every file from a real master database',
  { skip: !sqlite || !existsSync(sqlite) },
  async () => {
    const { files, meta: built } = await buildFromSqlite(sqlite!, {
      assetRevision: null,
      builtAt: '2026-12-14T00:00:00.000Z',
      gachas: [],
      masterVersion: 'real',
      versionCode: 1,
    });
    assert.ok(built.counts.cards > 0);
    // Without an asset revision no image has a path, the star's neither.
    assert.equal(built.rarityAnimation, null);
    assert.equal(files.size, built.counts.cards + 7);
    // Parsing drops keys a schema does not know: equal output means the
    // schemas (and so the API reference) cover every field.
    for (const [key, value] of files) {
      const schema = key.endsWith('/cards.json')
        ? payloadSchemas.CardList
        : key.endsWith('/members.json')
          ? payloadSchemas.Members
          : key.endsWith('/home.json')
            ? payloadSchemas.Home
            : key.endsWith('/search.json')
              ? payloadSchemas.SearchIndex
              : key.endsWith('/themes.json')
                ? payloadSchemas.Themes
                : key.includes('/cards/')
                  ? payloadSchemas.CardDetail
                  : undefined;
      if (!schema) continue;
      const payload = { ...(value as Record<string, unknown>) };
      delete payload.masterVersion;
      delete payload.schemaVersion;
      assert.deepEqual(schema.parse(payload), payload, key);
    }
  },
);

test('the build reads the song charts the asset index lists', async () => {
  const { deps } = fakeDeps({
    objects: {
      'assets/objects/aa/chart.sus': '#MUSIC_ID m0001',
      'pipeline/assets/100-7/index.json': JSON.stringify({
        revisionId: '100-7',
        rules: {
          'music-chart': {
            m0001_easy: { default: 'objects/aa/chart.sus' },
          },
        },
        schemaVersion: 2,
      }),
    },
  });
  deps.assetsBucket = 'assets';
  const seen: (ReadonlyMap<string, string> | undefined)[] = [];
  const build = deps.build;
  deps.build = async (path, context) => {
    seen.push(context.charts);
    return build(path, context);
  };
  await runDataBuild(deps, { masterVersion: mv });
  assert.deepEqual([...(seen[0] ?? [])], [['m0001_easy', '#MUSIC_ID m0001']]);
});

test('what the build left out is named in the marker and the run record', async () => {
  const { deps, objects } = fakeDeps({});
  const build = deps.build;
  deps.build = async (path, context) => ({
    ...(await build(path, context)),
    problems: ['chart m0001_easy left out: bad lane z'],
  });
  const result = await runDataBuild(deps, { masterVersion: mv });
  assert.equal(result.skipped, false);
  assert.deepEqual(read(objects, `data/${mv}/_done.json`).problems, [
    'chart m0001_easy left out: bad lane z',
  ]);
  assert.equal(read(objects, 'data/current.json').masterVersion, mv);
});
