import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readDone, recordRun, runKey, writeDone } from '../src/runs.ts';
import { fakeS3Client, readJson } from './fixtures/s3.ts';

function clock() {
  let t = Date.parse('2026-12-14T00:00:00Z');
  return () => new Date((t += 1000));
}

test('a successful run records its stages and warnings', async () => {
  const { fake, s3 } = fakeS3Client();
  const deps = { bucket: 'pipeline', now: clock(), s3 };
  let key = '';
  const result = await recordRun(
    deps,
    { inputs: { versionCode: '7' }, key: '7@1', step: 'contract' },
    async (run) => {
      key = runKey(run.record);
      assert.equal(
        (readJson(fake, `pipeline/${key}`) as { status: string }).status,
        'running',
      );
      await run.stage('download', async () => {});
      run.warn('split APK missing density config');
      return 42;
    },
  );
  assert.equal(result, 42);
  assert.match(key, /^runs\/20261214T000001\d*Z-contract-[0-9a-f]{6}\.json$/);
  assert.deepEqual(readJson(fake, `pipeline/${key}`), {
    finishedAt: '2026-12-14T00:00:04.000Z',
    inputs: { versionCode: '7' },
    key: '7@1',
    runId: key.slice(5, -5),
    schemaVersion: 1,
    stages: [
      {
        finishedAt: '2026-12-14T00:00:03.000Z',
        name: 'download',
        startedAt: '2026-12-14T00:00:02.000Z',
        status: 'succeeded',
      },
    ],
    startedAt: '2026-12-14T00:00:01.000Z',
    status: 'succeeded',
    step: 'contract',
    warnings: ['split APK missing density config'],
  });
});

test('a failing stage fails the run with the full error chain and rethrows', async () => {
  const { fake, s3 } = fakeS3Client();
  let key = '';
  await assert.rejects(
    recordRun(
      { bucket: 'pipeline', now: clock(), s3 },
      { inputs: {}, key: 'k', step: 'master' },
      async (run) => {
        key = runKey(run.record);
        await run.stage('decode', async () => {
          throw new Error('bad table', { cause: new Error('field 3') });
        });
      },
    ),
    /bad table/,
  );
  const record = readJson(fake, `pipeline/${key}`) as {
    error: { cause: { message: string }; message: string };
    stages: { status: string }[];
    status: string;
  };
  assert.equal(record.status, 'failed');
  assert.equal(record.stages[0]!.status, 'failed');
  assert.equal(record.error.message, 'bad table');
  assert.equal(record.error.cause.message, 'field 3');
});

test('a run keeps the summary its step reports', async () => {
  const { fake, s3 } = fakeS3Client();
  let key = '';
  await recordRun(
    { bucket: 'pipeline', now: clock(), s3 },
    { inputs: {}, key: 'k', step: 'assets' },
    async (run) => {
      key = runKey(run.record);
      run.summarize({ carried: 3, processed: 1 });
    },
  );
  assert.deepEqual(
    (readJson(fake, `pipeline/${key}`) as { summary: unknown }).summary,
    { carried: 3, processed: 1 },
  );
});

test('done markers round-trip and are absent until written', async () => {
  const { s3 } = fakeS3Client();
  const deps = { bucket: 'pipeline', s3 };
  assert.equal(await readDone(deps, 'contract/7'), undefined);
  await writeDone(deps, 'contract/7', {
    key: '7@1',
    runId: 'r',
    schemaVersion: 1,
  });
  assert.deepEqual(await readDone(deps, 'contract/7'), {
    key: '7@1',
    runId: 'r',
    schemaVersion: 1,
  });
});
