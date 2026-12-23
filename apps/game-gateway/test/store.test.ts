import { testDatabase } from '@holodori/server-kit/testing';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  applyChanges,
  difference,
  historyFields,
  type PlayerSnapshot,
  readProfile,
} from '../src/profile.ts';
import { playerHistory } from '../src/schema.ts';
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

  // A value that comes back on the same day is no change; hiding a section
  // is one, and so is showing it again.
  const later = new Date(next.getTime() + 24 * HOUR);
  await store.save(
    read(id, { characterRankPublishScopeType: 3, message: 'hm' }),
    later,
  );
  await store.save(
    read(id, { characterRankPublishScopeType: 3, message: 'bye' }),
    later,
  );
  assert.deepEqual((await history())[2]!.changes, { memberLevels: null });
  await store.save(read(id, { message: 'bye' }, levels(5, 8)), later);
  assert.deepEqual((await history())[2]!.changes, {
    memberLevels: { 'chr-00001': 5 },
  });
  const stored = await database.db.select().from(playerHistory);
  assert.deepEqual(
    stored.find(({ capturedOn }) => capturedOn === '2027-01-12')?.previous,
    { memberLevels: { 'chr-00001': 4 } },
  );
  await store.save(read(id, { message: 'bye' }, levels(4, 8)), later);
  assert.equal((await history()).length, 2);
});

test('every past day can be rebuilt', async () => {
  const id = 'AAAA0003';
  let seed = 7;
  const pick = <T>(...values: T[]): T => {
    seed = (seed * 48_271) % 2_147_483_647;
    return values[seed % values.length]!;
  };
  const map = () =>
    pick(null, () =>
      Object.fromEntries(
        ['a', 'b', 'c', 'd']
          .filter(() => pick(true, true, false))
          .map((key) => [key, pick(0, 1, 2)]),
      ),
    );
  const base = read(id);
  const look = (): PlayerSnapshot => ({
    ...base,
    emblems: pick(null, [], [{ emblemId: 'e1', position: 1 }]),
    name: pick('x', 'y'),
    profile: {
      ...base.profile,
      clears: map()?.() ?? null,
      memberLevels: map()?.() ?? null,
      topMembers: pick(null, [{ memberId: 'm', rating: pick(1, 2) }]),
    },
    rating: pick(null, 0, 5),
  });
  const start = Date.parse('2027-02-01T03:00:00Z');
  const ends = new Map<string, ReturnType<typeof historyFields>>();
  for (let day = 0; day < 60; day += 1) {
    for (let n = day === 0 ? 2 : pick(0, 1, 2, 4); n > 0; n -= 1) {
      const time = new Date(start + (day * 24 + 8 - n) * HOUR);
      const snapshot = look();
      await store.save(snapshot, time);
      ends.set(time.toISOString().slice(0, 10), historyFields(snapshot));
    }
  }
  const { history } = (await store.getFull([id]))[0]!;
  let state = history[0]!.changes as unknown as ReturnType<
    typeof historyFields
  >;
  assert.deepEqual(state, ends.get(history[0]!.date));
  const changed = new Map(history.map((entry) => [entry.date, entry.changes]));
  for (const [date, end] of ends) {
    if (date !== history[0]!.date)
      state = applyChanges(state, changed.get(date) ?? {});
    assert.deepEqual(state, end, date);
  }
  assert.ok(history.length > 30);
});

test('a difference names the entries of a map that are gone', () => {
  const from = historyFields(read('AAAA0001'));
  const to = { ...from, clears: { EXPERT: 5 }, level: 1 };
  const changes = difference(from, to);
  assert.deepEqual(changes, { clears: { EASY: null, EXPERT: 5 }, level: 1 });
  assert.deepEqual(applyChanges(from, changes), to);
  assert.deepEqual(applyChanges(to, difference(to, from)), from);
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
