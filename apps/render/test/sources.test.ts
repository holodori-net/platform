import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiError, createApi } from '../src/sources.ts';

/** A fetch that gives the answers in order: a status, or 'down' for no connection. */
function fakeFetch(answers: ('down' | number)[]) {
  const calls: string[] = [];
  const fetch = (async (url: string) => {
    calls.push(url);
    const answer = answers.shift() ?? 200;
    if (answer === 'down') throw new TypeError('fetch failed');
    return new Response(JSON.stringify({ ok: answer }), { status: answer });
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

function api(answers: ('down' | number)[], attempts = 3) {
  const { calls, fetch } = fakeFetch(answers);
  const sleeps: number[] = [];
  const read = createApi(
    {
      fetch,
      now: () => 0,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    },
    { attempts, base: 'https://api.test/v1/', retryDelayMs: 100, ttlMs: 1000 },
  );
  return { calls, read, sleeps };
}

test('tries again after a rollout answer (503, no connection) and returns the answer', async () => {
  const { calls, read, sleeps } = api([503, 'down']);
  assert.deepEqual(await read('/cards/a', { game: 'cht' }), { ok: 200 });
  assert.equal(calls.length, 3);
  assert.equal(calls[0], 'https://api.test/v1/cards/a?game=cht');
  assert.deepEqual(sleeps, [100, 200]);
});

test('gives up after the last attempt with the last status', async () => {
  const { calls, read } = api([503, 502, 504]);
  await assert.rejects(
    read('/cards/a', {}),
    (error) => error instanceof ApiError && error.statusCode === 504,
  );
  assert.equal(calls.length, 3);
});

test('does not try again when the request itself is wrong (404)', async () => {
  const { calls, read, sleeps } = api([404]);
  await assert.rejects(
    read('/cards/missing', {}),
    (error) => error instanceof ApiError && error.statusCode === 404,
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(sleeps, []);
});

test('keeps an answer and forgets a failure', async () => {
  const ok = api([200]);
  await ok.read('/meta', {});
  await ok.read('/meta', {});
  assert.equal(ok.calls.length, 1);

  const failing = api([404, 200], 1);
  await assert.rejects(failing.read('/meta', {}));
  assert.deepEqual(await failing.read('/meta', {}), { ok: 200 });
  assert.equal(failing.calls.length, 2);
});
