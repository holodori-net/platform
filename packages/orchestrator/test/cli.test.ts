import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type OrchestratorCliDeps, runOrchestratorCli } from '../src/cli.ts';

function fakeDeps(overrides: Partial<OrchestratorCliDeps> = {}) {
  const calls = {
    deployContainer: [] as string[],
    logs: [] as { fields: unknown; level: string; msg: string }[],
    orchestrate: 0,
    stderr: '',
    stdout: '',
  };
  const deps: OrchestratorCliDeps = {
    deployContainer: async (manifestText) => {
      calls.deployContainer.push(manifestText);
      return { image: 'image:1', name: 'holodori-render', status: 'applied' };
    },
    env: { S3_BUCKET_PIPELINE: 'pipeline' },
    log: (level, msg, fields) => calls.logs.push({ fields, level, msg }),
    orchestrate: async () => {
      calls.orchestrate++;
      return {
        archive: { reason: 'recent', status: 'skipped' },
        contract: {
          job: 'contract-100',
          key: '100@1',
          prefix: 'contract/100',
          status: 'done',
        },
        deleted: ['contract-99'],
        deletedDisks: [],
        failures: [],
        master: {
          job: 'master-0123456789abcdef',
          key: 'v@100@1',
          masterVersion: 'v',
          prefix: 'master/v',
          status: 'created',
        },
        mirror: { contract: { repo: 'android-protos', status: 'skipped' } },
        versionCode: 100,
      };
    },
    readFile: async () => '{"kind":"Container"}',
    stderr: (text) => {
      calls.stderr += text;
    },
    stdout: (text) => {
      calls.stdout += text;
    },
    ...overrides,
  };
  return { calls, deps };
}

test('orchestrate runs one pass and logs what it did', async () => {
  const { calls, deps } = fakeDeps();
  assert.equal(await runOrchestratorCli(deps, ['orchestrate']), 0);
  assert.equal(calls.orchestrate, 1);
  assert.deepEqual(calls.logs.at(-1), {
    fields: {
      archive: 'skipped',
      archiveError: undefined,
      archiveParts: undefined,
      archiveReason: 'recent',
      assetRevision: undefined,
      assets: undefined,
      command: 'orchestrate',
      contract: 'done',
      data: undefined,
      deleted: ['contract-99'],
      deletedDisks: [],
      master: 'created',
      mirrorArchive: undefined,
      mirrorContract: 'skipped',
      mirrorMaster: undefined,
      release: undefined,
      sweep: undefined,
      sweepPurged: undefined,
      versionCode: 100,
    },
    level: 'info',
    msg: 'orchestrator orchestrate finished',
  });
});

test('orchestrate takes no arguments', async () => {
  const { calls, deps } = fakeDeps();
  assert.equal(await runOrchestratorCli(deps, ['orchestrate', 'x']), 2);
  assert.equal(calls.orchestrate, 0);
  assert.match(calls.stderr, /takes no arguments/);
});

test('a failed pass exits 1 and logs the error', async () => {
  const { calls, deps } = fakeDeps({
    orchestrate: async () => {
      throw new Error(
        'orchestrate failed: job contract-100 exited with code 1',
      );
    },
  });
  assert.equal(await runOrchestratorCli(deps, ['orchestrate']), 1);
  assert.deepEqual(calls.logs.at(-1), {
    fields: {
      command: 'orchestrate',
      error: 'orchestrate failed: job contract-100 exited with code 1',
    },
    level: 'error',
    msg: 'orchestrator orchestrate failed',
  });
});

test('deploy-container reads the manifest file and reports the result', async () => {
  const { calls, deps } = fakeDeps({
    readFile: async (path) => {
      assert.equal(path, '/etc/holodori/render.json');
      return '{"kind":"Container"}';
    },
  });
  assert.equal(
    await runOrchestratorCli(deps, [
      'deploy-container',
      '/etc/holodori/render.json',
    ]),
    0,
  );
  assert.deepEqual(calls.deployContainer, ['{"kind":"Container"}']);
  assert.deepEqual(calls.logs.at(-1), {
    fields: {
      command: 'deploy-container',
      image: 'image:1',
      name: 'holodori-render',
      status: 'applied',
    },
    level: 'info',
    msg: 'orchestrator deploy-container finished',
  });
});

test('deploy-container needs exactly one file', async () => {
  const { calls, deps } = fakeDeps();
  assert.equal(await runOrchestratorCli(deps, ['deploy-container']), 2);
  assert.equal(calls.deployContainer.length, 0);
});

test('usage and unknown commands', async () => {
  const { calls, deps } = fakeDeps();
  assert.equal(await runOrchestratorCli(deps, []), 2);
  assert.match(calls.stderr, /Usage: orchestrator/);
  assert.equal(await runOrchestratorCli(deps, ['--help']), 0);
  assert.match(calls.stdout, /deploy-container/);
  assert.equal(await runOrchestratorCli(deps, ['probe']), 2);
  assert.match(calls.stderr, /unknown command: probe/);
});
