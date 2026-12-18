import { DATA_SCHEMA_VERSION } from '@holodori/game-data';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { activeJobs, orchestrateFollowing } from '../src/follow.ts';
import { OrchestrateError } from '../src/orchestrate.ts';
import { container, done, fakeDeps, now, settings } from './fixtures/fakes.ts';

const options = { followMs: 60_000, pollMs: 10_000 };
/** The data format, part of the data build's key and job name. */
const f = DATA_SCHEMA_VERSION;

/** fakeDeps with a clock that `sleep` moves forward. */
function followDeps(input: Parameters<typeof fakeDeps>[0]) {
  const fake = fakeDeps(input);
  let time = (input.now ?? now).getTime();
  const sleeps: number[] = [];
  const onSleep: (() => void)[] = [];
  const deps = {
    ...fake.deps,
    now: () => new Date(time),
    sleep: async (ms: number) => {
      sleeps.push(ms);
      time += ms;
      onSleep.shift()?.();
    },
  };
  return { ...fake, deps, onSleep, sleeps };
}

const passes = (logs: { msg: string }[]) =>
  logs.filter((entry) => entry.msg === 'orchestrate pass finished').length;

test('runs one pass when no job is running', async () => {
  const mv = '0123456789abcdef0123';
  const { deps, logs, sleeps } = followDeps({
    objects: {
      'pipeline/assets/100-7/_done.json': done('100-7@5@rabcd1234'),
      'pipeline/contract/100/_done.json': done('100@1'),
      [`pipeline/data/${mv}/_done.json`]: done(
        `${mv}@100-7@5@rabcd1234@${f}@gabcdef012345`,
      ),
      [`pipeline/master/${mv}/_done.json`]: done(`${mv}@100@1`),
    },
  });
  const summary = await orchestrateFollowing(deps, settings, options);
  assert.deepEqual(activeJobs(summary), []);
  assert.equal(passes(logs), 1);
  assert.deepEqual(sleeps, []);
});

test('starts the next step as soon as the running job exits', async () => {
  const { deps, hangar, logs, objects, onSleep } = followDeps({});
  // The contract job finishes during the second wait.
  onSleep.push(() => {});
  onSleep.push(() => {
    hangar.containers.set(
      'contract-100',
      container('contract-100', { exitCode: 0 }),
    );
    objects.set('pipeline/contract/100/_done.json', done('100@1'));
    // Assets is done too, so master has the CPUs to itself.
    objects.set('pipeline/assets/100-7/_done.json', done('100-7@5@rabcd1234'));
  });
  const summary = await orchestrateFollowing(deps, settings, {
    ...options,
    followMs: 25_000,
  });
  assert.equal(passes(logs), 2);
  assert.equal(summary.contract?.status, 'done');
  assert.equal(summary.master?.status, 'created');
  assert.ok(hangar.containers.has('master-0123456789abcdef'));
  assert.ok(summary.deleted.includes('contract-100'));
});

test('stops following at the deadline and leaves the job running', async () => {
  const { deps, logs, sleeps } = followDeps({});
  const summary = await orchestrateFollowing(deps, settings, options);
  assert.equal(passes(logs), 1);
  assert.deepEqual(sleeps, [10_000, 10_000, 10_000, 10_000, 10_000, 10_000]);
  assert.equal(summary.contract?.status, 'created');
});

test('runs a single pass when following is off', async () => {
  const { deps, logs, sleeps } = followDeps({});
  await orchestrateFollowing(deps, settings, { ...options, followMs: 0 });
  assert.equal(passes(logs), 1);
  assert.deepEqual(sleeps, []);
});

test('a failed check of a job is not an exit', async () => {
  const { deps, hangar, logs } = followDeps({});
  const get = hangar.client.get;
  let calls = 0;
  deps.hangar = {
    ...hangar.client,
    get: async (name) => {
      calls++;
      if (calls > 1) throw new Error('hangar is unreachable');
      return get(name);
    },
  };
  await orchestrateFollowing(deps, settings, {
    ...options,
    followMs: 20_000,
  });
  assert.equal(passes(logs), 1);
  assert.ok(
    logs.some((entry) => entry.msg === 'could not check a running job'),
  );
});

test('throws what the last pass threw, after following', async () => {
  const { deps, hangar, logs, objects, onSleep } = followDeps({
    containers: [container('contract-100', 'running')],
  });
  onSleep.push(() =>
    hangar.containers.set(
      'contract-100',
      container('contract-100', { exitCode: 2 }),
    ),
  );
  await assert.rejects(
    orchestrateFollowing(deps, settings, options),
    (error) =>
      error instanceof OrchestrateError &&
      error.summary.contract?.status === 'failed',
  );
  assert.equal(passes(logs), 2);
  assert.equal(objects.has('pipeline/contract/100/_done.json'), false);
});
