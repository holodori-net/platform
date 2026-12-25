import { DATA_SCHEMA_VERSION, sweepKey } from '@holodori/game-data';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { JobLogs } from '../src/job-logs.ts';

import { HangarError } from '../src/hangar.ts';
import {
  ArchiveStaleError,
  JobFailedError,
  orchestrate,
  OrchestrateError,
} from '../src/orchestrate.ts';
import { renderJobName, sweepJobName } from '../src/spec.ts';
import { container, disk, done, fakeDeps, settings } from './fixtures/fakes.ts';

const mv = '0123456789abcdef0123';
/** The data format, part of the data build's key and job name. */
const f = DATA_SCHEMA_VERSION;
const assetsDone = {
  'pipeline/assets/100-7/_done.json': done('100-7@5@rabcd1234'),
};
/** The contract and, so the tests below can ignore it, the asset revision. */
const contractDone = {
  'pipeline/contract/100/_done.json': done('100@1'),
  ...assetsDone,
};
const dataDone = {
  [`pipeline/data/${mv}/_done.json`]: done(
    `${mv}@100-7@5@rabcd1234@${f}@gabcdef012345`,
  ),
};
/** master and, so the tests below can ignore it, the data build. */
const masterDone = {
  [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
  ...dataDone,
};

const applyCalls = (calls: { args: readonly string[] }[]) =>
  calls.filter((c) => c.args.includes('apply'));

test('creates the contract job when the contract is missing, and stops there', async () => {
  const { deps, hangar, resolved } = fakeDeps({});
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary, {
    archive: {
      gachaRevision: 'abcdef012345',
      imported: 0,
      newGachaIds: [],
      reason: 'no-credential',
      status: 'skipped',
      written: 0,
    },
    contract: {
      job: 'contract-100',
      key: '100@1',
      prefix: 'contract/100',
      status: 'created',
    },
    deleted: [],
    deletedDisks: [],
    failures: [],
    mirror: { archive: { repo: 'archive', status: 'skipped' } },
    noticeImport: {
      job: 'archive-import-notices',
      key: 'notices@1',
      prefix: 'archive/import/notices',
      status: 'done',
    },
    versionCode: 100,
  });
  assert.equal(hangar.applied.length, 1);
  const manifest = hangar.applied[0] as {
    metadata: { name: string };
    spec: { args: string[]; image: string };
  };
  assert.equal(manifest.metadata.name, 'contract-100');
  assert.deepEqual(manifest.spec.args, ['contract', '100']);
  assert.equal(
    manifest.spec.image,
    `ghcr.io/holodori-net/holodori-contract:${'a'.repeat(40)}`,
  );
  assert.deepEqual(resolved, [], 'master waits for the contract');
});

test('a contract marker with another key counts as missing', async () => {
  const { deps, hangar } = fakeDeps({
    objects: { 'pipeline/contract/100/_done.json': done('100@0') },
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.contract?.status, 'created');
  assert.equal(hangar.applied.length, 1);
});

test('does nothing while the job is running or starting', async () => {
  for (const [state, status] of [
    ['running', 'running'],
    ['pulling', 'pending'],
  ] as const) {
    const { deps, hangar, logs } = fakeDeps({
      containers: [container('contract-100', state)],
    });
    const summary = await orchestrate(deps, settings);
    assert.equal(summary.contract?.status, status);
    assert.deepEqual(applyCalls(hangar.calls), []);
    assert.ok(hangar.containers.has('contract-100'));
    if (state === 'running')
      assert.ok(logs.some((l) => l.msg === 'job still running'));
  }
});

test('creates the master job when the contract is done and master is missing', async () => {
  const { deps, hangar, resolved } = fakeDeps({ objects: contractDone });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(resolved, [100]);
  assert.equal(summary.contract?.status, 'done');
  assert.deepEqual(summary.master, {
    job: 'master-0123456789abcdef',
    key: `${mv}@100@1`,
    masterVersion: mv,
    prefix: `master/${mv}`,
    status: 'created',
  });
  const manifest = hangar.applied[0] as {
    metadata: { name: string };
    spec: { args: string[]; image: string };
  };
  assert.equal(manifest.metadata.name, 'master-0123456789abcdef');
  assert.deepEqual(manifest.spec.args, ['master', '100']);
  assert.equal(
    manifest.spec.image,
    `ghcr.io/holodori-net/holodori-tools:${'a'.repeat(40)}`,
  );
});

test('publishes the finished contract before creating the master job', async () => {
  const { deps, mirrored } = fakeDeps({ objects: contractDone });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(mirrored, [
    { kind: 'archive' },
    { kind: 'contract', versionCode: 100 },
  ]);
  assert.deepEqual(summary.mirror, {
    archive: { repo: 'archive', status: 'skipped' },
    contract: { repo: 'android-protos', status: 'skipped' },
  });
});

test('publishes both outputs once both are done', async () => {
  const { deps, mirrored } = fakeDeps({
    objects: { ...contractDone, ...masterDone },
  });
  deps.mirror = async (target) => {
    mirrored.push(target);
    return {
      changed: 1,
      commit: 'c',
      deleted: 0,
      key: 'k',
      prefix: 'p',
      releaseCreated: true,
      repo: 'r',
      runId: 'run',
      sdkSync: undefined,
      skipped: false,
      tag: 't',
      tagCreated: true,
    };
  };
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(mirrored, [
    { kind: 'archive' },
    { kind: 'contract', versionCode: 100 },
    { kind: 'master', masterVersion: mv },
  ]);
  assert.deepEqual(summary.mirror, {
    archive: { repo: 'archive', status: 'published' },
    contract: { repo: 'android-protos', status: 'published' },
    master: { repo: 'android-database', status: 'published' },
  });
});

test('a failed contract publish does not hold back master, and is thrown', async () => {
  const { deps, hangar } = fakeDeps({ objects: contractDone });
  deps.mirror = async (target) => {
    if (target.kind === 'contract') throw new Error('GitHub is down');
    return { key: 'k', prefix: 'p', repo: 'r', skipped: true };
  };
  await assert.rejects(orchestrate(deps, settings), (error: unknown) => {
    assert.ok(error instanceof OrchestrateError);
    assert.deepEqual(error.summary.failures, ['GitHub is down']);
    assert.deepEqual(error.summary.mirror, {
      archive: { repo: 'archive', status: 'skipped' },
      contract: { repo: 'android-protos', status: 'failed' },
    });
    assert.equal(error.summary.master?.status, 'created');
    return true;
  });
  assert.equal(hangar.applied.length, 1);
});

test('does not publish an output whose job is still running', async () => {
  const { deps, mirrored } = fakeDeps({
    containers: [container('master-0123456789abcdef', 'running')],
    objects: contractDone,
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.master?.status, 'running');
  assert.deepEqual(mirrored, [
    { kind: 'archive' },
    { kind: 'contract', versionCode: 100 },
  ]);
});

test('creates the assets job when the contract is done and the revision is missing', async () => {
  const { deps, hangar } = fakeDeps({
    objects: {
      'pipeline/contract/100/_done.json': done('100@1'),
      ...masterDone,
    },
  });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.assets, {
    job: 'assets-100-7-5-rabcd1234',
    key: '100-7@5@rabcd1234',
    prefix: 'assets/100-7',
    revisionId: '100-7',
    status: 'created',
  });
  const manifest = hangar.applied[0] as {
    metadata: { name: string };
    spec: { args: string[]; image: string; resources: unknown };
  };
  assert.equal(hangar.applied.length, 1);
  assert.equal(manifest.metadata.name, 'assets-100-7-5-rabcd1234');
  assert.deepEqual(manifest.spec.args, ['assets', '100']);
  assert.equal(
    manifest.spec.image,
    `ghcr.io/holodori-net/holodori-assets:${'a'.repeat(40)}`,
  );
});

test('the assets job waits for the contract', async () => {
  const { deps, tools } = fakeDeps({});
  let asked = false;
  tools.resolveAssetRevision = async () => {
    asked = true;
    return 'x';
  };
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.assets, undefined);
  assert.equal(asked, false);
});

test('a failed asset revision lookup does not hold back master', async () => {
  const { deps, hangar, tools } = fakeDeps({
    objects: { 'pipeline/contract/100/_done.json': done('100@1') },
  });
  tools.resolveAssetRevision = async () => {
    throw new Error('catalog lookup failed');
  };
  await assert.rejects(orchestrate(deps, settings), (error: unknown) => {
    assert.ok(error instanceof OrchestrateError);
    assert.deepEqual(error.summary.failures, ['catalog lookup failed']);
    assert.equal(error.summary.master?.status, 'created');
    return true;
  });
  assert.equal(hangar.applied.length, 1);
});

test('finished assets job containers are deleted', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [container('assets-100-6', { exitCode: 0 })],
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.deleted, ['assets-100-6']);
  assert.equal(hangar.containers.size, 0);
});

test('an assets job for earlier rules is deleted at once while the current one runs', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [
      container('assets-100-7-r00000000', 'running'),
      // The export the pass tracks: kept.
      container('assets-100-7-5-rabcd1234', 'running'),
      // Other kinds keep the usual time before they count as hung.
      container('contract-98', 'running'),
    ],
    objects: contractDone,
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.assets?.job, 'assets-100-7-5-rabcd1234');
  assert.deepEqual(summary.deleted, ['assets-100-7-r00000000']);
  // master waits: the running jobs take the CPUs.
  assert.equal(summary.master?.status, 'pending');
  assert.deepEqual([...hangar.containers.keys()].sort(), [
    'assets-100-7-5-rabcd1234',
    'contract-98',
  ]);
});

test('creates the data job once master and assets are done', async () => {
  const { deps, hangar } = fakeDeps({
    objects: {
      ...contractDone,
      [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
    },
  });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.data, {
    assetRevision: '100-7',
    job: `data-0123456789abcdef-100-7-5-rabcd1234-f${f}-gabcdef01`,
    key: `${mv}@100-7@5@rabcd1234@${f}@gabcdef012345`,
    masterVersion: mv,
    prefix: `data/${mv}`,
    status: 'created',
  });
  assert.equal(hangar.applied.length, 1);
  const manifest = hangar.applied[0] as {
    spec: { args: string[]; env: { name: string }[]; image: string };
  };
  assert.deepEqual(manifest.spec.args, [
    mv,
    '--asset-revision',
    '100-7',
    '--gacha-revision',
    'abcdef012345',
  ]);
  assert.equal(
    manifest.spec.image,
    `ghcr.io/holodori-net/holodori-data:${'a'.repeat(40)}`,
  );
  assert.ok(!manifest.spec.env.some((e) => e.name === 'HOLODORI_BASE_URL'));
});

test('a new data format rebuilds past the container of the earlier one', async () => {
  // The job of the previous format finished and its container is still
  // there: it has another name, so the new key gets its own job and the
  // old container is cleaned up like any finished job.
  const { deps, hangar } = fakeDeps({
    containers: [container('data-0123456789abcdef-100-7', { exitCode: 0 })],
    objects: {
      ...contractDone,
      [`pipeline/data/${mv}/_done.json`]: done(`${mv}@100-7@1`),
      [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
    },
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.data?.status, 'created');
  assert.equal(summary.data?.key, `${mv}@100-7@5@rabcd1234@${f}@gabcdef012345`);
  assert.deepEqual(summary.failures, []);
  assert.deepEqual(summary.deleted, ['data-0123456789abcdef-100-7']);
  assert.deepEqual(
    hangar.applied.map(
      (m) => (m as { metadata: { name: string } }).metadata.name,
    ),
    [`data-0123456789abcdef-100-7-5-rabcd1234-f${f}-gabcdef01`],
  );
});

test('the data job waits for the assets job', async () => {
  const { deps, hangar } = fakeDeps({
    objects: {
      'pipeline/contract/100/_done.json': done('100@1'),
      [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
    },
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.assets?.status, 'created');
  assert.equal(summary.data, undefined);
  assert.deepEqual(
    hangar.applied.map(
      (m) => (m as { metadata: { name: string } }).metadata.name,
    ),
    ['assets-100-7-5-rabcd1234'],
  );
});

test('does nothing when both outputs are done', async () => {
  const { deps, hangar } = fakeDeps({
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.contract?.status, 'done');
  assert.equal(summary.master?.status, 'done');
  assert.deepEqual(summary.deleted, []);
  assert.deepEqual(
    hangar.calls.map((c) => c.args.slice(2).join(' ')),
    ['get ct -o json', 'get dk -o json'],
  );
});

test('deletes job containers that exited with code 0, and nothing else', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [
      container('contract-99', { exitCode: 0 }),
      container('master-00000000000000aa', { exitCode: 0 }),
      container('master-00000000000000bb', { exitCode: 2 }),
      container('contract-98', 'running'),
      container('garage', { exitCode: 0 }),
    ],
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.deleted, ['contract-99', 'master-00000000000000aa']);
  assert.deepEqual([...hangar.containers.keys()].sort(), [
    'contract-98',
    'garage',
    'master-00000000000000bb',
  ]);
});

test('a job that exited non-zero is an error and is not recreated', async () => {
  const { deps, hangar, logs } = fakeDeps({
    containers: [
      container('contract-100', { exitCode: 3 }),
      container('master-00000000000000aa', { exitCode: 0 }),
    ],
  });
  const error = await orchestrate(deps, settings).then(
    () => assert.fail('expected an error'),
    (e: unknown) => e,
  );
  assert.ok(error instanceof OrchestrateError);
  assert.match(error.message, /contract-100 exited with code 3/);
  assert.ok(error.cause instanceof JobFailedError);
  assert.equal(error.cause.exitCode, 3);
  assert.equal(error.summary.contract?.status, 'failed');
  assert.deepEqual(applyCalls(hangar.calls), []);
  assert.ok(hangar.containers.has('contract-100'));
  // Independent cleanup still happened.
  assert.deepEqual(error.summary.deleted, ['master-00000000000000aa']);
  assert.equal(logs.at(-1)?.level, 'error');
});

test('a job that exited 0 without its marker is an error and is kept', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [container('master-0123456789abcdef', { exitCode: 0 })],
    objects: contractDone,
  });
  await assert.rejects(orchestrate(deps, settings), (error: unknown) => {
    assert.ok(error instanceof OrchestrateError);
    assert.match(
      error.message,
      /master-0123456789abcdef exited with code 0 but its output does not record/,
    );
    assert.deepEqual(error.summary.deleted, []);
    return true;
  });
  assert.ok(hangar.containers.has('master-0123456789abcdef'));
  assert.deepEqual(applyCalls(hangar.calls), []);
});

test('a job that exited 0 after the marker was first read counts as done', async () => {
  const { deps, objects } = fakeDeps({
    containers: [container('contract-100', { exitCode: 0 })],
    objects: masterDone,
  });
  // The first read finds no marker; the job then turns out to have exited 0
  // and its marker appears before the second read.
  const get = deps.s3.get;
  let reads = 0;
  deps.s3 = {
    ...deps.s3,
    async get(bucket, key) {
      if (key === 'contract/100/_done.json' && ++reads === 2)
        objects.set(`${bucket}/${key}`, done('100@1'));
      return get(bucket, key);
    },
  };
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.contract?.status, 'done');
  assert.equal(summary.master?.status, 'done');
  assert.deepEqual(summary.deleted, ['contract-100']);
});

test('a failure to resolve the app version still cleans up, then throws', async () => {
  const { deps, tools } = fakeDeps({
    containers: [container('contract-99', { exitCode: 0 })],
  });
  tools.resolveAppVersion = async () => {
    throw new Error('Google Play version lookup failed');
  };
  await assert.rejects(orchestrate(deps, settings), (error: unknown) => {
    assert.ok(error instanceof OrchestrateError);
    assert.deepEqual(error.summary.deleted, ['contract-99']);
    assert.deepEqual(error.summary.failures, [
      'Google Play version lookup failed',
    ]);
    return true;
  });
});

test('several failures are thrown together', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [container('contract-100', { exitCode: 1 })],
  });
  const list = hangar.client.list;
  deps.hangar = {
    ...hangar.client,
    list: async () => {
      await list();
      throw new Error('hangar get ct exited with code 1: unavailable');
    },
  };
  await assert.rejects(orchestrate(deps, settings), (error: unknown) => {
    assert.ok(error instanceof OrchestrateError);
    assert.ok(error.cause instanceof AggregateError);
    assert.equal(error.summary.failures.length, 2);
    assert.match(
      error.message,
      /contract-100 exited with code 1;.*unavailable/,
    );
    return true;
  });
});

test('deletes failed and hung jobs no pass tracks any more, once past their time', async () => {
  const old = '2026-12-01T00:00:00Z';
  const { deps, hangar } = fakeDeps({
    containers: [
      // Left from an earlier data format: exited non-zero long ago.
      container(
        'data-0123456789abcdef-100-7-f2',
        { exitCode: 1 },
        { since: old },
      ),
      // Failed recently: still there to inspect.
      container('master-00000000000000bb', { exitCode: 2 }),
      // Never exited.
      container('assets-99-1', 'pulling', { createTime: old }),
      container('contract-98', 'running'),
      // Not a job, whatever its age.
      container('garage', 'running', { createTime: old }),
      container('claude-dev', { exitCode: 1 }, { createTime: old, since: old }),
      container('web', { exitCode: 1 }, { createTime: old, since: old }),
    ],
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.deleted, [
    'data-0123456789abcdef-100-7-f2',
    'assets-99-1',
  ]);
  assert.deepEqual([...hangar.containers.keys()].sort(), [
    'claude-dev',
    'contract-98',
    'garage',
    'master-00000000000000bb',
    'web',
  ]);
});

test('a failed job the pass still wants is kept however old it is', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [
      container(
        'master-0123456789abcdef',
        { exitCode: 1 },
        { since: '2026-11-01T00:00:00Z' },
      ),
    ],
    objects: contractDone,
  });
  await assert.rejects(orchestrate(deps, settings), OrchestrateError);
  assert.ok(hangar.containers.has('master-0123456789abcdef'));
});

test('stale jobs stay when the pass could not work out which jobs it tracks', async () => {
  const { deps, tools } = fakeDeps({
    containers: [
      container(
        'master-00000000000000bb',
        { exitCode: 2 },
        { since: '2026-11-01T00:00:00Z' },
      ),
    ],
  });
  tools.resolveAppVersion = async () => {
    throw new Error('Google Play version lookup failed');
  };
  await assert.rejects(orchestrate(deps, settings), (error: unknown) => {
    assert.ok(error instanceof OrchestrateError);
    assert.deepEqual(error.summary.deleted, []);
    return true;
  });
});

test('deletes expired development containers, then their disks a pass later', async () => {
  const past = { 'holodori.net/expires-at': '2026-12-13T00:00:00Z' };
  const future = { 'holodori.net/expires-at': '2027-01-01T00:00:00Z' };
  const old = '2026-12-01T00:00:00Z';
  const { deps, hangar } = fakeDeps({
    containers: [
      container('dev-expired', 'running', { annotations: past }),
      // Renewed: the annotation wins over the age.
      container('dev-renewed', 'running', {
        annotations: future,
        createTime: old,
      }),
      // No annotation: seven days from creation.
      container('dev-old', 'running', { createTime: old }),
      container('dev-new', 'running'),
      container('claude-dev', 'running', {
        annotations: past,
        createTime: old,
      }),
    ],
    disks: [
      disk('dev-expired', { annotations: past }),
      disk('dev-renewed', { annotations: past }),
      disk('dev-orphan', { createTime: old }),
      disk('dev-new'),
      disk('garage', { annotations: past, createTime: old }),
      disk('claude-dev', { annotations: past, createTime: old }),
    ],
    objects: { ...contractDone, ...masterDone },
  });
  const first = await orchestrate(deps, settings);
  assert.deepEqual(first.deleted, ['dev-expired', 'dev-old']);
  assert.deepEqual(first.deletedDisks, ['dev-orphan']);
  const second = await orchestrate(deps, settings);
  assert.deepEqual(second.deleted, []);
  assert.deepEqual(second.deletedDisks, ['dev-expired']);
  assert.deepEqual([...hangar.containers.keys()].sort(), [
    'claude-dev',
    'dev-new',
    'dev-renewed',
  ]);
  assert.deepEqual([...hangar.disks.keys()].sort(), [
    'claude-dev',
    'dev-new',
    'dev-renewed',
    'garage',
  ]);
});

test('a development object with no usable time is kept', async () => {
  const bare = { metadata: { name: 'dev-bare' } };
  const { deps, hangar } = fakeDeps({
    containers: [bare],
    disks: [
      {
        metadata: {
          annotations: { 'holodori.net/expires-at': 'soon' },
          name: 'dev-odd',
        },
      },
    ],
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.deleted, []);
  assert.deepEqual(summary.deletedDisks, []);
  assert.ok(hangar.disks.has('dev-odd'));
});

test('while the gacha archive cannot be read, a build with any gacha revision counts', async () => {
  const { deps, hangar } = fakeDeps({
    objects: {
      ...contractDone,
      ...dataDone,
      [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
    },
  });
  deps.resolveGachaRevision = async () => {
    throw new Error('archive is down');
  };
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.data?.status, 'done');
  assert.equal(summary.data?.key, `${mv}@100-7@5@rabcd1234@${f}`);
  assert.deepEqual(hangar.applied, []);
});

test('without the gacha archive a missing build runs with the gachas it can get', async () => {
  const { deps, hangar } = fakeDeps({
    objects: {
      ...contractDone,
      [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
    },
  });
  deps.resolveGachaRevision = async () => {
    throw new Error('archive is down');
  };
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.data?.status, 'created');
  const manifest = hangar.applied[0] as {
    metadata: { name: string };
    spec: { args: string[] };
  };
  assert.equal(
    manifest.metadata.name,
    `data-0123456789abcdef-100-7-5-rabcd1234-f${f}`,
  );
  assert.deepEqual(manifest.spec.args, [mv, '--asset-revision', '100-7']);
});

test('the archive step gets the versionCode and master version once the contract is done', async () => {
  const waiting = fakeDeps({});
  await orchestrate(waiting.deps, settings);
  assert.deepEqual(waiting.archived, [[undefined, undefined]]);

  const ready = fakeDeps({ objects: { ...contractDone, ...masterDone } });
  await orchestrate(ready.deps, settings);
  assert.deepEqual(ready.archived, [[100, mv]]);
  // The master version is resolved once and used for both.
  assert.deepEqual(ready.resolved, [100]);
});

test('without a master version the archive step still runs, and the failure is thrown', async () => {
  const { archived, deps, hangar, tools } = fakeDeps({ objects: contractDone });
  tools.resolveMasterVersion = async () => {
    throw new Error('Master/Get failed');
  };
  await assert.rejects(orchestrate(deps, settings), (error) => {
    assert.ok(error instanceof OrchestrateError);
    assert.deepEqual(error.summary.failures, ['Master/Get failed']);
    assert.equal(error.summary.archive?.status, 'skipped');
    assert.equal(error.summary.master, undefined);
    return true;
  });
  assert.deepEqual(archived, [[100, undefined]]);
  assert.deepEqual(hangar.applied, []);
});

test('the data build uses the gachas the archive step of the same pass collected', async () => {
  let revision = 'abcdef012345';
  const { deps, hangar } = fakeDeps({
    archive: async () => {
      revision = '0123456789ab';
      return {
        collectedAt: '2026-12-14T00:10:00.000Z',
        gachaRevision: revision,
        imported: 0,
        newGachaIds: ['gacha-new'],
        status: 'collected',
        written: 2,
      };
    },
    objects: { ...contractDone, ...masterDone },
  });
  deps.resolveGachaRevision = async () => revision;
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.archive, {
    collectedAt: '2026-12-14T00:10:00.000Z',
    gachaRevision: '0123456789ab',
    imported: 0,
    newGachaIds: ['gacha-new'],
    status: 'collected',
    written: 2,
  });
  assert.equal(summary.data?.status, 'created');
  assert.equal(summary.data?.key, `${mv}@100-7@5@rabcd1234@${f}@g0123456789ab`);
  assert.deepEqual(
    (hangar.applied[0] as { spec: { args: string[] } }).spec.args.slice(-2),
    ['--gacha-revision', '0123456789ab'],
  );
});

test('a failed archive step is reported and logged without failing the pass', async () => {
  const { deps, hangar, logs, mirrored } = fakeDeps({
    archive: async () => {
      throw new Error('gacha id set mismatch for eng');
    },
    objects: contractDone,
  });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.archive, {
    error: 'gacha id set mismatch for eng',
    status: 'failed',
  });
  assert.deepEqual(summary.failures, []);
  assert.deepEqual(
    logs.filter(({ level }) => level === 'warn'),
    [
      {
        fields: { error: 'gacha id set mismatch for eng', step: 'archive' },
        level: 'warn',
        msg: 'the archive step failed',
      },
    ],
  );
  assert.equal(logs.at(-1)?.level, 'info');
  // The other steps went on.
  assert.equal(summary.master?.status, 'created');
  assert.deepEqual(mirrored, [
    { kind: 'archive' },
    { kind: 'contract', versionCode: 100 },
  ]);
  assert.equal(hangar.applied.length, 1);
});

test('a stale archive fails the pass without holding back the other steps', async () => {
  const stale = 'the archive is stale: last error: UNAUTHENTICATED';
  const thrown = fakeDeps({
    archive: async () => {
      throw new ArchiveStaleError(stale);
    },
    objects: contractDone,
  });
  await assert.rejects(orchestrate(thrown.deps, settings), (error) => {
    assert.ok(error instanceof OrchestrateError);
    assert.deepEqual(error.summary.archive, {
      error: stale,
      stale,
      status: 'failed',
    });
    assert.deepEqual(error.summary.failures, [stale]);
    assert.equal(error.summary.master?.status, 'created');
    return true;
  });
  assert.ok(!thrown.logs.some(({ level }) => level === 'warn'));

  // Between attempts the step is skipped, and the pass still fails.
  const skipped = fakeDeps({
    archive: async () => ({
      gachaRevision: 'abcdef012345',
      imported: 0,
      lastError: 'UNAUTHENTICATED',
      newGachaIds: [],
      reason: 'recent',
      stale,
      status: 'skipped',
      written: 0,
    }),
    objects: { ...contractDone, ...masterDone },
  });
  await assert.rejects(orchestrate(skipped.deps, settings), (error) => {
    assert.ok(error instanceof OrchestrateError);
    assert.equal(error.summary.archive?.status, 'skipped');
    assert.deepEqual(error.summary.failures, [stale]);
    assert.equal(error.summary.data?.status, 'done');
    return true;
  });
});

test('what the data build left out fails every pass, and the data goes on', async () => {
  const { deps } = fakeDeps({ objects: { ...contractDone, ...masterDone } });
  const marker = await deps.s3.get('pipeline', `data/${mv}/_done.json`);
  await deps.s3.put(
    'pipeline',
    `data/${mv}/_done.json`,
    JSON.stringify({
      ...JSON.parse(new TextDecoder().decode(marker!.body)),
      problems: ['chart m0001_easy left out: bad lane z'],
    }),
    { contentType: 'application/json' },
  );
  await assert.rejects(orchestrate(deps, settings), (error) => {
    assert.ok(error instanceof OrchestrateError);
    assert.deepEqual(error.summary.failures, [
      'the data is incomplete: chart m0001_easy left out: bad lane z',
    ]);
    assert.equal(error.summary.data?.status, 'done');
    return true;
  });
});

test('a game in maintenance is no failure', async () => {
  const refused = 'grpc-status 3: IN_MAINTENANCE';
  const stale = `the archive is stale: last error: ${refused}`;
  for (const archive of [
    async () => {
      throw new ArchiveStaleError(stale);
    },
    async () => ({
      gachaRevision: 'abcdef012345',
      imported: 0,
      lastError: refused,
      newGachaIds: [],
      reason: 'recent' as const,
      stale,
      status: 'skipped' as const,
      written: 0,
    }),
  ]) {
    const { deps, tools } = fakeDeps({ archive, objects: contractDone });
    tools.resolveMasterVersion = async () => {
      throw new Error(`[manifest jpn] /rpc.api.Master/Get ${refused}`);
    };
    const summary = await orchestrate(deps, settings);
    assert.equal(summary.maintenance, true);
    assert.deepEqual(summary.failures, []);
    assert.equal(summary.assets?.status, 'done');
    assert.equal(summary.master, undefined);
    assert.equal(summary.data, undefined);
  }
});

test('the notice import job is created once while its marker is missing', async () => {
  const { deps, hangar } = fakeDeps({ noticesImported: false });
  const summary = await orchestrate(deps, settings);
  assert.deepEqual(summary.noticeImport, {
    job: 'archive-import-notices',
    key: 'notices@1',
    prefix: 'archive/import/notices',
    status: 'created',
  });
  const manifest = hangar.applied[0] as {
    metadata: { name: string };
    spec: { args: string[]; image: string };
  };
  assert.equal(manifest.metadata.name, 'archive-import-notices');
  assert.deepEqual(manifest.spec.args, ['archive', 'import-notices']);
  assert.equal(
    manifest.spec.image,
    `ghcr.io/holodori-net/holodori-tools:${'a'.repeat(40)}`,
  );
  // The other steps go on in the same pass.
  assert.equal(summary.contract?.status, 'created');

  // While it exists nothing is created again.
  const waiting = await orchestrate(deps, settings);
  assert.equal(waiting.noticeImport?.status, 'pending');
  assert.equal(
    hangar.applied.filter(
      (m) =>
        (m as { metadata: { name: string } }).metadata.name ===
        'archive-import-notices',
    ).length,
    1,
  );
});

test('a finished notice import is deleted and never created again', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [container('archive-import-notices', { exitCode: 0 })],
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.noticeImport?.status, 'done');
  assert.deepEqual(summary.deleted, ['archive-import-notices']);
  const next = await orchestrate(deps, settings);
  assert.equal(next.noticeImport?.status, 'done');
  assert.deepEqual(applyCalls(hangar.calls), []);
});

test('a failed notice import is reported, kept and holds back nothing', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [container('archive-import-notices', { exitCode: 1 })],
    noticesImported: false,
    objects: contractDone,
  });
  const error = await orchestrate(deps, settings).then(
    () => assert.fail('the pass should fail'),
    (error: unknown) => error,
  );
  assert.ok(error instanceof OrchestrateError);
  assert.match(error.message, /archive-import-notices exited with code 1/);
  assert.equal(error.summary.noticeImport?.status, 'failed');
  assert.equal(error.summary.master?.status, 'created');
  assert.ok(hangar.containers.has('archive-import-notices'));
});

/** Log followers that record each job and answer `created` once per job. */
function fakeJobLogs(fail?: string) {
  const followers = new Set<string>();
  const calls: string[] = [];
  const jobLogs: JobLogs = {
    async follow(job) {
      calls.push(job);
      if (job === fail) throw new Error(`could not create Job logs-${job}`);
      if (followers.has(job)) return 'exists';
      followers.add(job);
      return 'created';
    },
  };
  return { calls, jobLogs };
}

test('a created job gets a log follower in the same pass, and only once', async () => {
  const { deps } = fakeDeps({});
  const { calls, jobLogs } = fakeJobLogs();
  const first = await orchestrate({ ...deps, jobLogs }, settings);
  assert.equal(first.contract?.status, 'created');
  assert.deepEqual(first.followed, ['contract-100']);
  const second = await orchestrate({ ...deps, jobLogs }, settings);
  assert.deepEqual(second.followed, []);
  assert.deepEqual(calls, ['contract-100', 'contract-100']);
});

test('log followers go to every job that has not exited, and nothing else', async () => {
  const { deps } = fakeDeps({
    containers: [
      container('contract-100', 'running'),
      container('assets-99-1-rold', 'pulling'),
      container('master-0000000000000000', { exitCode: 1 }),
      container('data-x', { exitCode: 0 }),
      container('dev-box', 'running'),
      container('garage', 'running'),
    ],
  });
  const { calls, jobLogs } = fakeJobLogs();
  const summary = await orchestrate({ ...deps, jobLogs }, settings);
  assert.deepEqual(calls, ['contract-100', 'assets-99-1-rold']);
  assert.deepEqual(summary.followed, ['contract-100', 'assets-99-1-rold']);
});

test('a follower that cannot be created fails the pass and holds back nothing', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [
      container('contract-100', 'running'),
      container('archive-import-notices', 'running'),
      container('data-x', { exitCode: 0 }),
    ],
  });
  const { calls, jobLogs } = fakeJobLogs('contract-100');
  await assert.rejects(
    orchestrate({ ...deps, jobLogs }, settings),
    (error: unknown) =>
      error instanceof OrchestrateError &&
      error.summary.failures.length === 1 &&
      /could not create Job logs-contract-100/.test(
        error.summary.failures[0] ?? '',
      ) &&
      error.summary.deleted.includes('data-x'),
  );
  assert.deepEqual(calls, ['contract-100', 'archive-import-notices']);
  assert.equal(hangar.containers.has('contract-100'), true);
});

test('without log followers the summary has no followed list', async () => {
  const { deps } = fakeDeps({});
  const summary = await orchestrate(deps, settings);
  assert.equal('followed' in summary, false);
});

const renderSettings = {
  ...settings,
  render: {
    apiBase: 'http://api.example:8080/api/v1',
    tailnetSecret: 'render-job-tailnet',
  },
};
const dataKey = `${mv}@100-7@5@rabcd1234@${f}@gabcdef012345`;
const renderJob = renderJobName(mv, dataKey);

test('the pregen job draws the data build once it is done', async () => {
  const { deps, hangar } = fakeDeps({
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, renderSettings);
  assert.match(renderJob, /^render-0123456789abcdef-[0-9a-f]{8}-rnative-3$/);
  assert.deepEqual(summary.render, {
    job: renderJob,
    key: `${dataKey}@render-native-3@2`,
    prefix: `render/${mv}`,
    status: 'created',
  });
  const manifest = hangar.applied[0] as {
    spec: {
      args: string[];
      command: string[];
      env: { name: string; value: string }[];
      image: string;
      resources: unknown;
      tailscale: unknown;
    };
  };
  assert.deepEqual(manifest.spec.args, [
    'pregen',
    '--master',
    mv,
    '--key',
    `${dataKey}@render-native-3@2`,
  ]);
  assert.equal(manifest.spec.command.at(-1), 'dist/cli.js');
  assert.equal(
    manifest.spec.image,
    `ghcr.io/holodori-net/holodori-render:${'a'.repeat(40)}`,
  );
  assert.deepEqual(manifest.spec.resources, {
    cpu: '3',
    disk: '2Gi',
    memory: '3Gi',
  });
  assert.deepEqual(manifest.spec.tailscale, {
    authSecret: 'render-job-tailnet',
    hostname: renderJob,
  });
  const env = Object.fromEntries(
    manifest.spec.env.map((e) => [e.name, e.value]),
  );
  assert.equal(env.RENDER_API_BASE, 'http://api.example:8080/api/v1');
  assert.equal(env.RENDER_CONCURRENCY, '3');
  assert.equal(env.S3_BUCKET_PIPELINE, 'pipeline');
});

test('without render settings there is no pregen step', async () => {
  const { deps, hangar } = fakeDeps({
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.render, undefined);
  assert.equal(hangar.applied.length, 0);
});

test('a drawn data build is not drawn again', async () => {
  const { deps, hangar } = fakeDeps({
    objects: {
      ...contractDone,
      ...masterDone,
      [`pipeline/render/${mv}/_done.json`]: done(
        `${dataKey}@render-native-3@2`,
      ),
    },
  });
  const summary = await orchestrate(deps, renderSettings);
  assert.equal(summary.render?.status, 'done');
  assert.equal(hangar.applied.length, 0);
});

test('the pregen job runs beside the jobs it fits with', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [container('archive-import-other', 'running')],
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, renderSettings);
  assert.equal(summary.render?.status, 'created');
  assert.equal(hangar.applied.length, 1);
});

test('the pregen job waits while the running jobs take its CPUs', async () => {
  const { deps, hangar, logs } = fakeDeps({
    containers: [
      container('contract-98', 'running'),
      container('master-00000000000000aa', 'running'),
    ],
    objects: { ...contractDone, ...masterDone },
  });
  const summary = await orchestrate(deps, renderSettings);
  assert.equal(summary.render?.status, 'pending');
  assert.equal(hangar.applied.length, 0);
  assert.ok(
    logs.some(
      (l) =>
        l.msg === 'job waits for another job' &&
        (l.fields as Record<string, unknown>).busy === 'contract-98',
    ),
  );
});

test('a running pregen job makes way for a job that does not fit', async () => {
  const { deps, hangar, logs } = fakeDeps({
    containers: [
      container(renderJob, 'running'),
      container('master-00000000000000aa', 'running'),
    ],
  });
  const summary = await orchestrate(deps, renderSettings);
  assert.equal(summary.contract?.status, 'created');
  assert.ok(!hangar.containers.has(renderJob));
  assert.ok(
    logs.some(
      (l) =>
        l.msg === 'job preempted' &&
        (l.fields as Record<string, unknown>).job === renderJob,
    ),
  );
});

test('a job waits while the running jobs take the CPUs it needs', async () => {
  const { deps, hangar, logs } = fakeDeps({
    containers: [
      container('assets-100-7-5-rabcd1234', 'running'),
      container('contract-98', 'running'),
    ],
    objects: { 'pipeline/contract/100/_done.json': done('100@1') },
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.master?.status, 'pending');
  assert.ok(
    !hangar.applied.some((m) =>
      (m as { metadata: { name: string } }).metadata.name.startsWith('master-'),
    ),
  );
  assert.ok(
    logs.some(
      (l) =>
        l.msg === 'job waits for another job' &&
        (l.fields as Record<string, unknown>).busy ===
          'assets-100-7-5-rabcd1234',
    ),
  );
});

test('jobs that fit the CPUs together run side by side', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [container('archive-import-other', 'running')],
    objects: {
      ...contractDone,
      [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
    },
  });
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.data?.status, 'created');
  assert.equal(hangar.applied.length, 1);
});

test('a job Hangar refuses for its quota waits', async () => {
  const { deps, logs } = fakeDeps({});
  deps.hangar = {
    ...deps.hangar,
    create: () =>
      Promise.reject(
        new HangarError(
          'hangar apply failed',
          1,
          'error: resource_exhausted: quota exceeded\n',
        ),
      ),
  };
  const summary = await orchestrate(deps, settings);
  assert.equal(summary.contract?.status, 'pending');
  assert.deepEqual(summary.failures, []);
  assert.ok(logs.some((l) => l.msg === 'job waits for quota'));
});

test('the probe is asked again when the contract finished after it looked', async () => {
  const { deps, objects, tools } = fakeDeps({});
  const probe = deps.probe;
  deps.probe = async () => {
    const answer = await probe();
    objects.set('pipeline/contract/100/_done.json', done('100@1'));
    return answer;
  };
  const summary = await orchestrate(deps, settings);
  assert.equal(tools.probes.length, 2);
  assert.equal(summary.contract?.status, 'done');
  assert.equal(summary.master?.status, 'created');
});

const renderKey = `${dataKey}@render-native-3@2`;
const drawn = {
  ...contractDone,
  ...masterDone,
  [`pipeline/render/${mv}/_done.json`]: done(renderKey),
  'pipeline/data/current.json': JSON.stringify({
    assetRevision: '100-7',
    builtAt: '2026-12-14T00:00:00.000Z',
    masterVersion: mv,
    previous: null,
    schemaVersion: DATA_SCHEMA_VERSION,
    versionCode: 100,
  }),
};
const deleting = {
  ...renderSettings,
  sweep: { deletes: true, maxObjects: 5000 },
};
const sweepOf = (settings: typeof renderSettings | typeof deleting) =>
  sweepJobName(
    mv,
    sweepKey(
      renderKey,
      'sweep' in settings
        ? settings.sweep
        : { deletes: false, maxObjects: 5000 },
    ),
  );
const applied = (hangar: { applied: unknown[] }) =>
  hangar.applied as {
    metadata: { name: string };
    spec: { args: string[]; image: string };
  }[];

test('the sweep follows the pregen job and only lists by default', async () => {
  const { deps, hangar, objects } = fakeDeps({ objects: drawn });
  const summary = await orchestrate(deps, renderSettings);
  assert.equal(summary.sweep?.status, 'created');
  const [job] = applied(hangar);
  assert.equal(job!.metadata.name, sweepOf(renderSettings));
  assert.match(job!.metadata.name, /^sweep-0123456789abcdef-[0-9a-f]{8}$/);
  assert.deepEqual(job!.spec.args, [
    'sweep',
    '--master',
    mv,
    '--render-key',
    renderKey,
    '--max-objects',
    '5000',
  ]);
  assert.match(job!.spec.image, /holodori-data:/);

  // Once done it does not run again for this build, due or not.
  hangar.containers.clear();
  objects.set(
    'pipeline/sweep/_done.json',
    done(sweepKey(renderKey, { deletes: false, maxObjects: 5000 })),
  );
  objects.set(
    'pipeline/sweep/due.json',
    JSON.stringify({ dueAt: '2026-12-13T00:00:00.000Z' }),
  );
  const again = await orchestrate(deps, renderSettings);
  assert.equal(again.sweep?.status, 'done');
  assert.equal(hangar.applied.length, 1);
});

test('the sweep waits for the previews and for the live version', async () => {
  const first = fakeDeps({ objects: { ...contractDone, ...masterDone } });
  assert.equal(
    (await orchestrate(first.deps, renderSettings)).sweep,
    undefined,
  );
  const rolledBack = fakeDeps({
    objects: {
      ...drawn,
      'pipeline/data/current.json': drawn[
        'pipeline/data/current.json'
      ]!.replace(mv, 'older'),
    },
  });
  const summary = await orchestrate(rolledBack.deps, renderSettings);
  assert.equal(summary.sweep, undefined);
  assert.equal(rolledBack.hangar.applied.length, 0);
});

test('a deleting sweep needs the CDN purge and runs again when files are due', async () => {
  const { deps, hangar, logs, objects } = fakeDeps({ objects: drawn });
  await orchestrate(deps, deleting);
  assert.ok(!applied(hangar)[0]!.spec.args.includes('--delete'));
  assert.ok(logs.some((l) => /only lists/.test(l.msg)));
  assert.equal(deleting.sweep.deletes, true);

  hangar.containers.clear();
  hangar.applied.length = 0;
  deps.purgeObjects = async () => undefined;
  await orchestrate(deps, deleting);
  assert.ok(applied(hangar)[0]!.spec.args.includes('--delete'));

  hangar.containers.clear();
  hangar.applied.length = 0;
  objects.set(
    'pipeline/sweep/_done.json',
    done(sweepKey(renderKey, deleting.sweep)),
  );
  const due = (dueAt: null | string) =>
    objects.set('pipeline/sweep/due.json', JSON.stringify({ dueAt }));
  due(null);
  assert.equal((await orchestrate(deps, deleting)).sweep?.status, 'done');
  due('2026-12-14T00:20:00.000Z');
  assert.equal((await orchestrate(deps, deleting)).sweep?.status, 'done');
  due('2026-12-14T00:10:00.000Z');
  assert.equal((await orchestrate(deps, deleting)).sweep?.status, 'created');
});

test('a sweep waits while a job that writes files runs', async () => {
  const { deps, hangar } = fakeDeps({
    containers: [container('assets-99-1-5-rold', 'running')],
    objects: drawn,
  });
  // The assets job is superseded and deleted at the end of the pass.
  const summary = await orchestrate(deps, renderSettings);
  assert.equal(summary.sweep?.status, 'pending');
  assert.equal(hangar.applied.length, 0);
});

test('only a recent running sweep holds up the jobs that write files', async () => {
  const objects = { 'pipeline/contract/100/_done.json': done('100@1') };
  const sweeping = (
    createTime: string,
    state: 'running' | { exitCode: number },
  ) =>
    fakeDeps({
      containers: [container('sweep-x', state, { createTime })],
      objects,
    });
  const recent = sweeping('2026-12-14T00:00:00Z', 'running');
  const held = await orchestrate(recent.deps, settings);
  assert.equal(held.assets?.status, 'pending');
  assert.equal(held.master?.status, 'created');

  const stuck = sweeping('2026-12-13T23:49:00Z', 'running');
  const freed = await orchestrate(stuck.deps, settings);
  assert.equal(freed.assets?.status, 'created');
  assert.ok(!stuck.hangar.containers.has('sweep-x'));

  const failed = sweeping('2026-12-14T00:00:00Z', { exitCode: 1 });
  assert.equal(
    (await orchestrate(failed.deps, settings)).assets?.status,
    'created',
  );
});

test('deleted files leave the CDN once no sweep runs, and stay listed until then', async () => {
  const list = 'pipeline/sweep/purge/run-0.json';
  const { deps, hangar, objects } = fakeDeps({
    containers: [container('sweep-x', 'running')],
    objects: { [list]: JSON.stringify({ keys: ['objects/a', 'objects/b'] }) },
  });
  const purged: string[] = [];
  let fail = true;
  deps.purgeObjects = async (keys) => {
    if (fail) throw new Error('the Cloudflare purge failed (HTTP 500)');
    purged.push(...keys);
  };
  assert.equal((await orchestrate(deps, settings)).sweepPurged, undefined);
  hangar.containers.delete('sweep-x');
  await assert.rejects(orchestrate(deps, settings), /purge failed/);
  assert.ok(objects.has(list));
  fail = false;
  assert.equal((await orchestrate(deps, settings)).sweepPurged, 2);
  assert.deepEqual(purged, ['objects/a', 'objects/b']);
  assert.ok(!objects.has(list));
});
