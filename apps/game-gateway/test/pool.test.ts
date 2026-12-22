import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Bot } from '../src/bot.ts';
import type { PlayerSnapshot } from '../src/profile.ts';

import { GameUnavailable } from '../src/bot.ts';
import { createPool, GameBusy } from '../src/pool.ts';

const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A game account that answers when told to. */
function fakeBot(name = 'bot') {
  const calls: {
    fail: () => Promise<void>;
    ok: () => Promise<void>;
    playerId: string;
  }[] = [];
  const bot: Bot = {
    close: async () => undefined,
    name,
    profile: (playerId) =>
      new Promise((resolve, reject) => {
        calls.push({
          fail: () => {
            reject(new GameUnavailable('no'));
            return settle() as Promise<void>;
          },
          ok: () => {
            resolve({ playerId } as PlayerSnapshot);
            return settle() as Promise<void>;
          },
          playerId,
        });
      }),
  };
  return { bot, calls };
}

test('lookups wait until the accounts are open, and 10 s at most', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const pool = createPool();
  const { bot, calls } = fakeBot();
  const early = pool.lookup('A', '1');
  t.mock.timers.tick(9_000);
  assert.equal(calls.length, 0);
  pool.open([bot]);
  await calls[0]!.ok();
  assert.equal((await early)?.playerId, 'A');
  await pool.close();
  const never = pool.lookup('B', '1');
  t.mock.timers.tick(10_000);
  await assert.rejects(never, GameBusy);
  assert.equal(pool.takeStats().busy, 1);
});

test('five at once, then one per second and account', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const pool = createPool();
  const one = fakeBot('one');
  const two = fakeBot('two');
  pool.open([one.bot, two.bot]);
  for (let n = 0; n < 14; n += 1) void pool.lookup(`P${n}`, String(n));
  assert.equal(one.calls.length, 5);
  assert.equal(two.calls.length, 5);
  for (let n = 0; n < 11; n += 1) t.mock.timers.tick(100);
  assert.equal(one.calls.length, 6);
  assert.equal(two.calls.length, 6);
  // The background does not get a turn while people wait.
  assert.equal(await pool.background('X'), 'skipped');
  await pool.close();
});

test('one person has one lookup running; others pass by', async () => {
  const pool = createPool();
  const { bot, calls } = fakeBot();
  pool.open([bot]);
  void pool.lookup('A', 'ada');
  void pool.lookup('B', 'ada');
  void pool.lookup('C', 'eve');
  assert.deepEqual(
    calls.map(({ playerId }) => playerId),
    ['A', 'C'],
  );
  await calls[0]!.ok();
  assert.equal(calls[2]!.playerId, 'B');
  await pool.close();
});

test('only lookups that still wait are shared', async () => {
  const pool = createPool();
  const { bot, calls } = fakeBot();
  pool.open([bot]);
  const running = pool.lookup('A', '1');
  const fresh = pool.lookup('A', '2');
  assert.equal(calls.length, 2);
  const waiting = pool.lookup('B', '1');
  const shared = pool.lookup('B', '1');
  await calls[0]!.ok();
  assert.equal(calls.length, 3);
  await calls[1]!.ok();
  await calls[2]!.ok();
  await Promise.all([running, fresh, waiting, shared]);
  assert.equal(pool.takeStats().calls, 3);
  await pool.close();
});

test('the other account steps in, and a failing one rests', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const pool = createPool();
  const one = fakeBot('one');
  const two = fakeBot('two');
  pool.open([one.bot, two.bot]);
  const first = pool.lookup('A', '1');
  await one.calls[0]!.fail();
  await two.calls[0]!.ok();
  assert.equal((await first)?.playerId, 'A');
  await pool.close();
});

test('when every account rests, lookups fail at once until one wakes up', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const pool = createPool();
  const { bot, calls } = fakeBot();
  pool.open([bot]);
  for (let n = 0; n < 3; n += 1) {
    const lookup = pool.lookup('A', '1');
    await Promise.all([
      assert.rejects(lookup, GameUnavailable),
      calls[n]!.fail(),
    ]);
  }
  assert.equal(pool.isAvailable(), false);
  await assert.rejects(pool.lookup('A', '1'), GameUnavailable);
  assert.equal(await pool.background('A'), 'skipped');
  assert.equal(calls.length, 3);
  t.mock.timers.tick(60_000);
  assert.equal(pool.isAvailable(), true);
  const again = pool.lookup('A', '1');
  await calls[3]!.ok();
  assert.equal((await again)?.playerId, 'A');
  await pool.close();
});
