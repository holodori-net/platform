import { testDatabase } from '@holodori/server-kit/testing';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type { Bot } from '../src/bot.ts';

import { createApp } from '../src/app.ts';
import { GameUnavailable } from '../src/bot.ts';
import {
  backgroundInterval,
  createPlayers,
  type Players,
} from '../src/players.ts';
import { createPool, type Pool } from '../src/pool.ts';
import { readProfile } from '../src/profile.ts';
import { createPlayerStore, type PlayerStore } from '../src/store.ts';
import { gameResponse } from './helpers.ts';

const TOKEN = 'internal-token-for-tests-0123456789';
const HOUR = 3_600_000;
const clock = { now: new Date('2027-01-10T04:00:00Z') };
const game = new Map<string, string>();
const asked: string[] = [];
let down = false;
let linked: string[] = [];
let database: Awaited<ReturnType<typeof testDatabase>>;
let app: ReturnType<typeof createApp>;
let players: Players;
let pool: Pool;
let store: PlayerStore;

before(async () => {
  database = await testDatabase(
    'game',
    fileURLToPath(new URL('../migrations', import.meta.url)),
  );
  store = createPlayerStore(database.db);
  pool = createPool({ burst: 1000, failures: 2, restMs: 0 });
  const bot: Bot = {
    close: async () => undefined,
    name: 'bot',
    profile: async (playerId) => {
      asked.push(playerId);
      if (down) throw new GameUnavailable('down');
      const message = game.get(playerId);
      return message === undefined
        ? null
        : readProfile(gameResponse(playerId, { message }));
    },
  };
  pool.open([bot]);
  const log = () => undefined;
  players = createPlayers({
    boundPlayers: async () => linked,
    log,
    now: () => clock.now,
    pool,
    store,
  });
  app = createApp({
    internalToken: TOKEN,
    isAvailable: pool.isAvailable,
    log,
    players,
    ready: async () => true,
    store,
  });
});
after(async () => {
  await pool.close();
  await database.close();
});

async function post(path: string, body: unknown, token = TOKEN) {
  const response = await app.request(`/internal/v1/players/${path}`, {
    body: JSON.stringify(body),
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    method: 'POST',
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const answer: any = await response.json().catch(() => null);
  return { answer, status: response.status };
}

test('everything needs the internal token', async () => {
  for (const path of ['lookup', 'batch', 'refresh', 'other'])
    assert.equal((await post(path, {}, 'x')).status, 401);
  assert.equal((await app.request('/healthz')).status, 200);
});

test('a lookup reads the game now and stores the answer', async () => {
  game.set('AAAA0001', 'one');
  const body = { playerId: 'AAAA0001', userKey: 'u' };
  const first = await post('lookup', body);
  assert.equal(first.status, 200);
  assert.equal(first.answer.player.status, 'one');
  assert.equal(first.answer.player.syncedAt, clock.now.toISOString());
  game.set('AAAA0001', 'two');
  assert.equal((await post('lookup', body)).answer.player.status, 'two');
  const batch = await post('batch', { playerIds: ['AAAA0001', 'ZZZZ0000'] });
  assert.equal(batch.answer.gameAvailable, true);
  assert.equal(batch.answer.players.length, 1);
  assert.equal('data' in batch.answer.players[0], false);
  const full = await post('batch', { full: true, playerIds: ['AAAA0001'] });
  assert.equal(full.answer.players[0].data.statusText, 'two');
  assert.equal(full.answer.players[0].history.length, 1);
});

test('unknown players, a silent game, and bad requests', async () => {
  const body = { playerId: 'ZZZZ0000', userKey: 'u' };
  const unknown = await post('lookup', body);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.answer.error.code, 'player_not_found');
  assert.equal((await post('lookup', { playerId: 'x' })).status, 400);
  assert.equal(
    (await post('batch', { playerIds: Array(101).fill('AAAA0001') })).status,
    400,
  );
  down = true;
  clock.now = new Date(clock.now.getTime() + 1000);
  const failed = await post('lookup', { playerId: 'AAAA0001', userKey: 'u' });
  assert.equal(failed.status, 503);
  assert.equal(failed.answer.error.code, 'game_unavailable');
  const [player] = await store.get(['AAAA0001']);
  assert.ok(player!.lastAttemptAt > player!.syncedAt);
  assert.equal(player!.status, 'two');
  down = false;
});

test('the background updates viewed players first, then the linked ones daily', async () => {
  game.set('AAAA0002', 'x');
  game.set('AAAA0003', 'x');
  for (const playerId of ['AAAA0002', 'AAAA0003'])
    await post('lookup', { playerId, userKey: 'u' });
  linked = ['AAAA0001', 'AAAA0002'];
  asked.length = 0;
  await players.updateOne();
  assert.deepEqual(asked, []);
  clock.now = new Date(clock.now.getTime() + 24 * HOUR);
  assert.equal(
    (await post('refresh', { playerIds: ['AAAA0002', 'AAAA0002'] })).status,
    202,
  );
  for (let n = 0; n < 4; n += 1) await players.updateOne();
  // AAAA0003 belongs to nobody any more.
  assert.deepEqual(asked, ['AAAA0002', 'AAAA0001']);
});

test('the background keeps pace with the number of linked players', () => {
  assert.equal(backgroundInterval(0), 30_000);
  assert.equal(backgroundInterval(1_900), 30_000);
  assert.equal(Math.round(backgroundInterval(5_000)), 11_520);
  assert.equal(backgroundInterval(100_000), 2_000);
});
