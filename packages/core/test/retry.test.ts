import assert from 'node:assert/strict';
import { test } from 'node:test';

import { retry } from '../src/retry.ts';

function sleeper() {
  const waits: number[] = [];
  return { sleep: async (ms: number) => void waits.push(ms), waits };
}

test('retry backs off exponentially until success', async () => {
  const deps = sleeper();
  const result = await retry(
    deps,
    { attempts: 4, baseDelayMs: 100 },
    async (n) => {
      if (n < 3) throw new Error(`try ${n}`);
      return n;
    },
  );
  assert.equal(result, 3);
  assert.deepEqual(deps.waits, [100, 200]);
});

test('retry rethrows the last error and stops on non-retryable ones', async () => {
  const deps = sleeper();
  await assert.rejects(
    retry(deps, { attempts: 2, baseDelayMs: 1 }, async (n) => {
      throw new Error(`try ${n}`);
    }),
    /try 2/,
  );
  let calls = 0;
  await assert.rejects(
    retry(
      sleeper(),
      { attempts: 5, baseDelayMs: 1, retryable: () => false },
      async () => {
        calls++;
        throw new Error('fatal');
      },
    ),
    /fatal/,
  );
  assert.equal(calls, 1);
});
