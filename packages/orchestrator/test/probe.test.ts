import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  cachedProbe,
  type Probe,
  probeArgs,
  type ProbeKnown,
  probeSchema,
} from '../src/probe.ts';
import { fakeProbe, type FakeTools, memoryS3 } from './fixtures/fakes.ts';

const mv = '0123456789abcdef0123';

function tools(): FakeTools & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    probes: [],
    resolveAppVersion: async () => {
      asked.push('play');
      return 100;
    },
    resolveAssetRevision: async () => {
      asked.push('catalog');
      return '100-7';
    },
    resolveMasterVersion: async () => {
      asked.push('master');
      return mv;
    },
  };
}

const contractDone = (objects: Map<string, string>) =>
  objects.set(
    'pipeline/contract/100/_done.json',
    JSON.stringify({ key: '100@1', runId: 'r', schemaVersion: 1 }),
  );

test('probe arguments carry only the known versions', () => {
  assert.deepEqual(probeArgs({}), ['probe']);
  assert.deepEqual(
    probeArgs({ assetRevision: '100-7', masterVersion: mv, versionCode: 100 }),
    [
      'probe',
      '--version-code',
      '100',
      '--master-version',
      mv,
      '--asset-revision',
      '100-7',
    ],
  );
});

test('the game is asked at most once with success per run', async () => {
  const objects = new Map<string, string>();
  const fake = tools();
  const run = fakeProbe({ bucket: 'pipeline', s3: memoryS3(objects) }, fake);
  const probe = cachedProbe((known) => run(known));

  // Before the contract is done only Google Play is asked.
  await probe();
  await probe();
  assert.deepEqual(fake.asked, ['play']);
  assert.deepEqual(fake.probes, [{}, { versionCode: 100 }]);

  // Once it is done, the game API and the catalog, once each.
  contractDone(objects);
  const full = await probe();
  assert.ok(full.master && 'key' in full.master);
  assert.deepEqual(fake.asked, ['play', 'master', 'catalog']);

  // Everything is known: the tools are not run again.
  assert.equal(await probe(), full);
  assert.equal(fake.probes.length, 3);
});

test('a version that failed to resolve is asked again by the next probe', async () => {
  const objects = new Map<string, string>();
  contractDone(objects);
  const fake = tools();
  let fail = true;
  fake.resolveMasterVersion = async () => {
    fake.asked.push('master');
    if (fail) throw new Error('Master/Get failed');
    return mv;
  };
  const run = fakeProbe({ bucket: 'pipeline', s3: memoryS3(objects) }, fake);
  const probe = cachedProbe((known) => run(known));
  const first = await probe();
  assert.deepEqual(first.master, { error: 'Master/Get failed' });
  fail = false;
  await probe();
  assert.deepEqual(fake.asked, ['play', 'master', 'catalog', 'master']);
  assert.deepEqual(fake.probes.at(-1), {
    assetRevision: '100-7',
    versionCode: 100,
  } satisfies ProbeKnown);
});

test('the schema accepts what the tools print and rejects bad job names', async () => {
  const objects = new Map<string, string>();
  contractDone(objects);
  const probe = await fakeProbe(
    { bucket: 'pipeline', s3: memoryS3(objects) },
    tools(),
  )();
  assert.deepEqual(probeSchema.parse(JSON.parse(JSON.stringify(probe))), probe);
  const bad: Probe = {
    ...probe,
    contract: { ...probe.contract, job: 'Contract_100' },
  };
  assert.throws(() => probeSchema.parse(bad));
});
