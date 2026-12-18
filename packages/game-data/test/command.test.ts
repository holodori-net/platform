import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runDataMain } from '../src/command.ts';
import { parseDataArgs, validateAgainst } from '../src/index.ts';

test('parses the master version and an optional asset revision', () => {
  assert.deepEqual(parseDataArgs(['mv1']), { masterVersion: 'mv1' });
  assert.deepEqual(parseDataArgs(['mv1', '--asset-revision', '100-7']), {
    assetRevision: '100-7',
    masterVersion: 'mv1',
  });
  assert.deepEqual(parseDataArgs(['mv1', '--replay-history']), {
    masterVersion: 'mv1',
    replayHistory: true,
  });
});

test('rejects missing, extra and malformed arguments', () => {
  for (const args of [[], ['a', 'b'], ['a/b'], ['mv', '--asset-revision']])
    assert.throws(() => parseDataArgs(args), /Usage|invalid/);
});

test('validation rejects an empty build', () => {
  assert.throws(() =>
    validateAgainst(
      {
        assetRevision: null,
        builtAt: '2026-12-14T00:00:00.000Z',
        counts: { cards: 0, groups: 0, members: 0 },
        gameLocales: [],
        masterVersion: 'mv',
        schemaVersion: 1,
        versionCode: 1,
      },
      undefined,
    ),
  );
});

test('the data image runs the build and logs its result', async () => {
  const logs: { fields: unknown; level: string; msg: string }[] = [];
  const calls: (readonly string[])[] = [];
  const deps = {
    data: async (args: readonly string[]) => {
      calls.push(args);
      return { key: 'mv@100-7', prefix: 'data/mv', skipped: true as const };
    },
    env: {},
    log: (level: string, msg: string, fields?: unknown) => {
      logs.push({ fields, level, msg });
    },
  };
  const args = ['mv', '--asset-revision', '100-7'];
  assert.equal(await runDataMain(deps, args), 0);
  assert.deepEqual(calls, [args]);
  assert.deepEqual(logs.at(-1), {
    fields: { key: 'mv@100-7', prefix: 'data/mv', skipped: true },
    level: 'info',
    msg: 'data finished',
  });
  assert.equal(await runDataMain(deps, []), 2);
  assert.equal(calls.length, 1);
  deps.data = async () => {
    throw new Error('validation failed');
  };
  assert.equal(await runDataMain(deps, args), 1);
  assert.equal(logs.at(-1)?.msg, 'data failed');
});
