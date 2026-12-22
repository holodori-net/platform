import { testDatabase } from '@holodori/server-kit/testing';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { mergeChanges, readProfile } from '../src/profile.ts';
import { createPlayerStore, type PlayerStore } from '../src/store.ts';
import { gameResponse } from './helpers.ts';

const HOUR = 3_600_000;
let database: Awaited<ReturnType<typeof testDatabase>>;
let store: PlayerStore;
before(async () => {
  database = await testDatabase(
    'game',
    fileURLToPath(new URL('../migrations', import.meta.url)),
  );
  store = createPlayerStore(database.db);
});
after(() => database.close());

const read = (...args: Parameters<typeof gameResponse>) =>
  readProfile(gameResponse(...args))!;

test('reads a public profile', () => {
  const player = read('AAAA0001');
  assert.equal(player.oshiMemberId, 'chr-00015');
  assert.equal(player.rating, 700);
  assert.equal(player.statusText, 'hello');
  assert.deepEqual(player.profile.clears, { EASY: 9, EXPERT: 4 });
  assert.deepEqual(player.profile.miniGames, { JUMP_ROPE: 109 });
  assert.deepEqual(player.profile.memberLevels, {
    'chr-00001': 3,
    'chr-00002': 7,
  });
  assert.equal(player.profile.topDeck?.rank, 'S');
  assert.equal(player.profile.topDeck?.plus, 2);
  assert.equal(player.profile.liveTower, 0);
  assert.equal(player.profile.lastOnlineAt, '2027-01-15T08:00:00.000Z');
  assert.equal(player.profile.background, null);
});

test('sections that are not for everyone are null, not 0', () => {
  for (const scope of [0, 2, 3]) {
    const player = read('AAAA0001', {
      achievementPublishScopeType: scope,
      characterRankPublishScopeType: scope,
      emblemPublishScopeType: scope,
      highestLiveDeckEvaluationPublishScopeType: scope,
      liveResultPublishScopeType: scope,
      liveTowerPublishScopeType: scope,
      miniGameResultPublishScopeType: scope,
      musicHighestScoreRatingPublishScopeType: scope,
    });
    const { lastOnlineAt, ...rest } = player.profile;
    assert.ok(lastOnlineAt);
    assert.ok(Object.values(rest).every((value) => value === null));
    assert.equal(player.rating, null);
    assert.equal(player.emblems, null);
    assert.equal(player.name, 'Player');
  }
});

test('an answer without a player is nobody', () => {
  assert.equal(readProfile(gameResponse('')), null);
  assert.equal(readProfile({} as ReturnType<typeof gameResponse>), null);
});

test('history: all of it first, then changes, one row per Taipei day', async () => {
  const id = 'AAAA0002';
  // 23:00 in Taipei.
  const start = new Date('2027-01-10T15:00:00Z');
  await store.save(read(id), start);
  await store.save(read(id), new Date(start.getTime() + 60_000));
  const history = async () => (await store.getFull([id]))[0]!.history;
  const [first, ...none] = await history();
  assert.deepEqual(none, []);
  assert.equal(first!.date, '2027-01-10');
  assert.equal(first!.changes.level, 52);
  assert.equal('lastOnlineAt' in first!.changes, false);

  const next = new Date(start.getTime() + HOUR);
  const levels = (a: number, b: number) => ({
    characterLevels: [
      { characterId: 'chr-00001', level: a },
      { characterId: 'chr-00002', level: b },
    ],
  });
  await store.save(
    read(id, { loginStatusLastUpdatedTime: 1n, message: 'bye' }, levels(4, 7)),
    next,
  );
  await store.save(read(id, { message: 'bye' }, levels(4, 8)), next);
  const rows = await history();
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], {
    changes: {
      memberLevels: { 'chr-00001': 4, 'chr-00002': 8 },
      statusText: 'bye',
    },
    date: '2027-01-11',
  });

  // Hiding a section is a change too, and so is showing it again.
  const later = new Date(next.getTime() + 24 * HOUR);
  await store.save(
    read(id, { characterRankPublishScopeType: 3, message: 'bye' }),
    later,
  );
  assert.deepEqual((await history())[2]!.changes, { memberLevels: null });
  await store.save(read(id, { message: 'bye' }, levels(5, 8)), later);
  assert.deepEqual((await history())[2]!.changes, {
    memberLevels: { 'chr-00001': 5, 'chr-00002': 8 },
  });
});

test('changes of one day merge into the newest values', () => {
  assert.deepEqual(
    mergeChanges(
      { level: 1, memberLevels: { a: 1, b: 2 } },
      { memberLevels: { b: 3 }, name: 'x' },
    ),
    { level: 1, memberLevels: { a: 1, b: 3 }, name: 'x' },
  );
});

test('a failed try keeps the data and moves the player to the back', async () => {
  const start = new Date('2027-01-20T04:00:00Z');
  await store.save(read('BBBB0001'), start);
  await store.save(read('BBBB0002'), new Date(start.getTime() + 1000));
  const both = ['BBBB0001', 'BBBB0002'];
  const due = (time: Date, ids = both) => store.nextDue(ids, time);
  assert.equal(await due(new Date(start.getTime() + HOUR)), null);
  // Midnight in Taipei.
  assert.equal(await due(new Date('2027-01-20T15:59:59Z')), null);
  const day = new Date('2027-01-20T16:00:00Z');
  assert.equal(await due(day), 'BBBB0001');
  await store.markAttempt('BBBB0001', day);
  assert.equal(await due(day), 'BBBB0002');
  assert.equal(await due(day, ['BBBB0001']), null);
  assert.equal(await due(day, []), null);
  const [player] = await store.get(['BBBB0001', 'CCCC0001']);
  assert.equal(player!.syncedAt, start.toISOString());
  assert.equal(player!.lastAttemptAt, day.toISOString());
  await store.markAttempt('CCCC0001', day);
  assert.equal((await store.get(['CCCC0001'])).length, 0);
});
