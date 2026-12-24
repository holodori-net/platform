import { objectKey, type S3Client, stableJson } from '@holodori/core';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';

import { DATA_SCHEMA_VERSION } from '../src/files.ts';
import { parseSweepArgs, runSweepMain } from '../src/sweep/command.ts';
import { sweepKey } from '../src/sweep/keys.ts';
import { pinnedObjects } from '../src/sweep/pinned.ts';
import {
  runSweep,
  type SweepDeps,
  type SweepOptions,
} from '../src/sweep/sweep.ts';

const sha = (body: string) => createHash('sha256').update(body).digest('hex');
const object = (body: string, ext = 'webp') => objectKey(sha(body), ext);
const preview = (body: string) => `og/${sha(body)}.jpg`;

const day = 24 * 60 * 60 * 1000;
const start = Date.parse('2026-12-24T00:00:00Z');
const mv = 'mv-5';
const options: SweepOptions = {
  deletes: false,
  masterVersion: mv,
  maxObjects: 5000,
  renderKey: 'render-key',
};

/**
 * A store with one live version: `live` and the pinned files are used by it,
 * `earlier` by an older kept lookup, `rollback` by the data version before,
 * `ancient` only by one that is past the protected ones.
 */
function world() {
  const files = new Map<string, Uint8Array>();
  const put = (id: string, body: string | Uint8Array) =>
    files.set(
      id,
      typeof body === 'string' ? new TextEncoder().encode(body) : body,
    );
  const json = (id: string, value: unknown) => put(id, stableJson(value));
  const store = (key: string, body = 'x') => put(`assets/${key}`, body);
  const lookup = (revisionId: string, names: Record<string, string>) =>
    put(
      `assets/lookup/${revisionId}.json`,
      gzipSync(stableJson({ files: names, revisionId })),
    );
  const changes = (
    run: string,
    value: { kept?: Record<string, unknown>; replaced?: object },
  ) =>
    put(
      `pipeline/assets/_changes/${run}.json.gz`,
      gzipSync(
        stableJson({ kept: {}, replaced: {}, schemaVersion: 1, ...value }),
      ),
    );
  const done = (prefix: string, key: string) =>
    json(`pipeline/${prefix}/_done.json`, {
      key,
      runId: 'run',
      schemaVersion: 1,
    });

  json('pipeline/data/current.json', {
    assetRevision: '100-7',
    builtAt: '2026-12-23T00:00:00.000Z',
    masterVersion: mv,
    previous: 'mv-4',
    schemaVersion: DATA_SCHEMA_VERSION,
    versionCode: 100,
  });
  json('pipeline/data/versions.json', {
    schemaVersion: DATA_SCHEMA_VERSION,
    versions: [mv, 'mv-4', 'mv-3', 'mv-2'].map((masterVersion) => ({
      assetRevision: '100-7',
      builtAt: '2026-12-23T00:00:00.000Z',
      cards: 1,
      masterVersion,
      versionCode: 100,
    })),
  });
  const data: Record<string, string> = {
    'mv-2': object('ancient'),
    'mv-3': object('live'),
    'mv-4': object('rollback'),
    [mv]: object('live'),
  };
  for (const [version, path] of Object.entries(data))
    json(`pipeline/data/${version}/cards.json`, { image: path });
  json('pipeline/assets/latest.json', { revisionId: '100-7' });
  done('assets/100-7', 'assets-key');
  done(`data/${mv}`, 'data-key');
  done(`render/${mv}`, 'render-key');
  json(`pipeline/render/${mv}/images.json`, {
    images: [sha('current preview')],
    key: 'render-key',
  });
  lookup('100-7', { 'cdn/a/x.webp': object('live') });
  lookup('100-6', { 'cdn/a/x.webp': object('earlier') });
  put('assets/lookup/latest.json', 'not read');
  for (const key of pinnedObjects) store(key);
  for (const name of ['live', 'earlier', 'rollback', 'ancient'])
    store(object(name));
  store(preview('current preview'));

  let time = start;
  const deleted: string[] = [];
  const logged: Record<string, unknown>[] = [];
  const s3: S3Client = {
    async delete(bucket, key) {
      deleted.push(`${bucket}/${key}`);
      files.delete(`${bucket}/${key}`);
    },
    async get(bucket, key) {
      const body = files.get(`${bucket}/${key}`);
      return body && { body, contentType: undefined, etag: undefined };
    },
    has: async (bucket, key) => files.has(`${bucket}/${key}`),
    async *list(bucket, prefix) {
      for (const [id, body] of [...files].sort(([a], [b]) => (a < b ? -1 : 1)))
        if (id.startsWith(`${bucket}/${prefix}`))
          yield {
            etag: '',
            key: id.slice(bucket.length + 1),
            size: body.length,
          };
    },
    async put(bucket, key, body) {
      put(`${bucket}/${key}`, body);
    },
  };
  const deps = {
    assetsBucket: 'assets',
    bucket: 'pipeline',
    log: ((_level, _message, fields) => {
      if (fields) logged.push(fields);
    }) as SweepDeps['log'],
    now: () => new Date(time),
    s3,
  };
  const read = (id: string): unknown => {
    const body = files.get(id)!;
    return JSON.parse(
      new TextDecoder().decode(id.endsWith('.gz') ? gunzipSync(body) : body),
    );
  };
  return {
    changes,
    deleted,
    deps,
    files,
    json,
    later: (ms: number) => (time += ms),
    logged,
    lookup,
    read,
    store,
    sweep: (extra: Partial<SweepOptions> = {}) =>
      runSweep(deps, { ...options, ...extra }),
    unused: () =>
      (
        read('pipeline/sweep/list.json.gz') as {
          unused: Record<string, string[]>;
        }
      ).unused,
  };
}

test('unused files are sorted by what became of them, and nothing used is listed', async () => {
  const w = world();
  for (const name of ['stretched', 'old art', 'dropped', 'apk'])
    w.store(object(name));
  w.store(preview('old preview'));
  w.changes('run-1', {
    kept: {
      [object('apk')]: { name: 'apk/f', reason: 'unknown' },
      [object('dropped')]: { name: 'cdn/c', reason: 'gone' },
      [object('old art')]: { name: 'cdn/b', reason: 'source-changed' },
    },
    replaced: {
      // Replaced once, but a kept revision still uses it.
      [object('earlier')]: 'cdn/a/x.webp',
      [object('rollback')]: 'cdn/a/x.webp',
      [object('stretched')]: 'cdn/d',
    },
  });
  const report = await w.sweep();
  assert.deepEqual(w.unused(), {
    gone: [object('dropped')],
    preview: [preview('old preview')],
    replaced: [object('stretched')],
    'source-changed': [object('old art')],
    unknown: [object('apk')],
    unrecorded: [object('ancient')],
  });
  assert.deepEqual(report.categories.replaced, { bytes: 1, count: 1 });
  assert.deepEqual(report.protectedVersions, [mv, 'mv-4', 'mv-3']);
  assert.deepEqual(w.deleted, []);
  assert.equal(
    (w.read('pipeline/sweep/_done.json') as { key: string }).key,
    sweepKey('render-key', options),
  );
  assert.deepEqual(w.read('pipeline/sweep/due.json'), {
    dueAt: '2027-01-07T00:00:00.000Z',
  });
});

test('the log names the first 50 unused files of a category', async () => {
  const w = world();
  for (let i = 0; i < 60; i++) w.store(preview(`old ${i}`));
  await w.sweep();
  const line = w.logged.find(({ category }) => category === 'preview');
  assert.equal(line?.count, 60);
  assert.deepEqual(line?.keys, w.unused().preview?.slice(0, 50));
});

test('only what stayed removable for 14 days is deleted, and it is listed for the purge first', async () => {
  const w = world();
  for (const name of ['stretched', 'dropped']) w.store(object(name));
  w.store(preview('old preview'));
  w.changes('run-1', {
    kept: { [object('dropped')]: { name: 'cdn/c', reason: 'gone' } },
    replaced: { [object('stretched')]: 'cdn/d' },
  });
  await w.sweep({ deletes: true });
  w.later(14 * day - 1);
  await w.sweep({ deletes: true });
  assert.deepEqual(w.deleted, []);
  w.later(1);
  // A sweep that only lists deletes nothing either way.
  const listed = await w.sweep();
  assert.equal(listed.due.count, 2);
  assert.deepEqual(w.deleted, []);

  const report = await w.sweep({ deletes: true });
  assert.equal(report.deleted.count, 2);
  assert.equal(report.nextDueAt, null);
  assert.deepEqual(w.deleted.sort(), [
    `assets/${object('stretched')}`,
    `assets/${preview('old preview')}`,
  ]);
  const purge = [...w.files.keys()].filter((id) =>
    id.startsWith('pipeline/sweep/purge/'),
  );
  assert.equal(purge.length, 1);
  assert.deepEqual(
    (w.read(purge[0]!) as { keys: string[] }).keys.sort(),
    [object('stretched'), preview('old preview')].sort(),
  );
  assert.deepEqual(w.read('pipeline/sweep/marks.json.gz'), { marks: {} });
});

test('a file used again loses its mark and waits anew', async () => {
  const w = world();
  w.store(object('stretched'));
  w.changes('run-1', { replaced: { [object('stretched')]: 'cdn/d' } });
  await w.sweep({ deletes: true });
  w.later(10 * day);
  w.lookup('100-6', { 'cdn/d': object('stretched') });
  await w.sweep({ deletes: true });
  w.lookup('100-6', {});
  w.later(10 * day);
  await w.sweep({ deletes: true });
  assert.deepEqual(w.deleted, []);
  w.later(14 * day);
  await w.sweep({ deletes: true });
  assert.deepEqual(w.deleted, [`assets/${object('stretched')}`]);
});

test('the files a kept Live2D model names stay', async () => {
  const w = world();
  const motion = object('motion', 'json');
  const model = object('model', 'json');
  w.store(motion);
  w.store(model, `{"File":"../${motion.slice('objects/'.length)}"}`);
  w.changes('run-1', {
    kept: {
      [model]: {
        name: 'cdn/m/Live2D/m.model3.json',
        reason: 'source-changed',
      },
    },
  });
  w.changes('run-2', { replaced: { [motion]: 'cdn/m/Live2D/a.motion3.json' } });
  await w.sweep();
  assert.equal(w.unused().replaced, undefined);
});

test('previews are left alone while the current ones are not known', async () => {
  for (const break_ of [
    (w: ReturnType<typeof world>) =>
      w.files.delete(`pipeline/render/${mv}/images.json`),
    (w: ReturnType<typeof world>) =>
      w.json(`pipeline/render/${mv}/images.json`, {
        images: [sha('current preview')],
        key: 'another',
      }),
    (w: ReturnType<typeof world>) =>
      w.files.delete(`assets/${preview('current preview')}`),
  ]) {
    const w = world();
    w.store(preview('old preview'));
    await w.sweep({ deletes: true });
    const { marks } = w.read('pipeline/sweep/marks.json.gz') as {
      marks: Record<string, string>;
    };
    assert.deepEqual(Object.keys(marks), [preview('old preview')]);
    w.later(20 * day);
    break_(w);
    const report = await w.sweep({ deletes: true });
    assert.equal(report.previewsKnown, false);
    assert.deepEqual(w.deleted, []);
    assert.deepEqual(w.read('pipeline/sweep/marks.json.gz'), { marks });
  }
});

test('a sweep stops before deleting when a table is missing, broken or not the live one', async () => {
  const cases: [RegExp, (w: ReturnType<typeof world>) => unknown][] = [
    [
      /lookup of asset revision 100-7/,
      (w) => w.files.delete('assets/lookup/100-7.json'),
    ],
    [
      /JSON|Unexpected/,
      (w) => w.files.set('assets/lookup/100-6.json', new Uint8Array([123])),
    ],
    [
      /live site uses are missing/,
      (w) => w.files.delete(`assets/${object('live')}`),
    ],
    [
      /live site uses are missing/,
      (w) => w.files.delete(`assets/${pinnedObjects[0]}`),
    ],
    [
      /versions.json is missing/,
      (w) => w.files.delete('pipeline/data/versions.json'),
    ],
    [
      /mv-3 has no files/,
      (w) => w.files.delete('pipeline/data/mv-3/cards.json'),
    ],
    [
      /100-8 is the latest/,
      (w) => w.json('pipeline/assets/latest.json', { revisionId: '100-8' }),
    ],
    [/pregen job/, (w) => w.files.delete(`pipeline/render/${mv}/_done.json`)],
    [
      /Invalid|expected/i,
      (w) => w.changes('run-9', { replaced: { 'data/x': 'y' } }),
    ],
  ];
  for (const [message, break_] of cases) {
    const w = world();
    w.store(object('stretched'));
    w.changes('run-1', { replaced: { [object('stretched')]: 'cdn/d' } });
    await w.sweep({ deletes: true });
    w.later(20 * day);
    break_(w);
    await assert.rejects(w.sweep({ deletes: true }), message);
    assert.deepEqual(w.deleted, []);
  }
});

test('a sweep stops when the live version changes while it runs', async () => {
  const w = world();
  w.store(object('stretched'));
  w.changes('run-1', { replaced: { [object('stretched')]: 'cdn/d' } });
  await w.sweep({ deletes: true });
  w.later(20 * day);
  const { list } = w.deps.s3;
  w.deps.s3.list = (bucket, prefix) => {
    if (prefix === 'og/')
      w.json('pipeline/assets/100-7/_done.json', {
        key: 'exported again',
        runId: 'by-hand',
        schemaVersion: 1,
      });
    return list(bucket, prefix);
  };
  await assert.rejects(w.sweep({ deletes: true }), /changed during the sweep/);
  assert.deepEqual(w.deleted, []);
});

test('more files than allowed are not deleted, and the error says how to allow them', async () => {
  const w = world();
  for (const name of ['one', 'two']) w.store(object(name));
  w.changes('run-1', {
    replaced: { [object('one')]: 'cdn/1', [object('two')]: 'cdn/2' },
  });
  await w.sweep({ deletes: true });
  w.later(14 * day);
  const listed = await w.sweep({ maxObjects: 1 });
  assert.match(listed.refusal!, /2 objects are due/);
  await assert.rejects(
    w.sweep({ deletes: true, maxObjects: 1 }),
    /SWEEP_MAX_OBJECTS to at least 2/,
  );
  assert.deepEqual(w.deleted, []);
  await w.sweep({ deletes: true, maxObjects: 2 });
  assert.equal(w.deleted.length, 2);
});

test('the arguments of the sweep', async () => {
  assert.deepEqual(
    parseSweepArgs(['--master', 'mv', '--render-key', 'k', '--delete']),
    { deletes: true, masterVersion: 'mv', maxObjects: 5000, renderKey: 'k' },
  );
  assert.throws(() => parseSweepArgs(['--master', 'mv']), /Usage: sweep/);
  const run = (sweep: () => Promise<never>, args: string[]) =>
    runSweepMain({ env: {}, log: () => undefined, sweep }, args);
  const fail = () => Promise.reject(new Error('refused'));
  assert.equal(await run(fail, ['--nope']), 2);
  assert.equal(await run(fail, ['--master', 'mv', '--render-key', 'k']), 1);
});
