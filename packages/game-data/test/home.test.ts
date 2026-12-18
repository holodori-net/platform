import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildHome,
  homeNewSongs,
  newestCards,
  newSongCandidates,
  upcomingBirthdays,
} from '../src/model/home.ts';
import { cardItem, text } from './fixtures.ts';

const ids = (cards: { id: string }[]) => cards.map((card) => card.id);

test('the newest batch shares the latest date, by rarity then id', () => {
  const latest = '2026-12-06T00:00:00.000Z';
  const result = newestCards([
    cardItem('old', { addedAt: '2026-11-20T00:00:00.000Z', rarity: 5 }),
    cardItem('b', { addedAt: latest, rarity: 4 }),
    cardItem('c', { addedAt: latest, rarity: 5 }),
    cardItem('a', { addedAt: latest, rarity: 5 }),
    cardItem('unknown'),
    cardItem('removed', { addedAt: latest, removedAt: latest }),
  ]);
  assert.equal(result.addedAt, latest);
  assert.deepEqual(ids(result.cards), ['a', 'c', 'b']);
});

test('without dates the newest cards are the eight with the highest order', () => {
  const cards = Array.from({ length: 10 }, (_, index) =>
    cardItem(`card-${index}`, { order: index }),
  );
  const result = newestCards([
    ...cards,
    cardItem('removed', { order: 99, removedAt: '2026-12-06T00:00:00.000Z' }),
  ]);
  assert.equal(result.addedAt, null);
  assert.deepEqual(
    ids(result.cards),
    [9, 8, 7, 6, 5, 4, 3, 2].map((index) => `card-${index}`),
  );
});

const member = (id: string, month: number, day: number, order = 1) => ({
  assetId: null,
  birthday: { day, month },
  color1: null,
  id,
  name: text(id),
  order,
});

test('home lists every birthday in calendar order and the sections with data', () => {
  const home = buildHome(
    [cardItem('a')],
    [member('dec', 12, 25), member('jan', 1, 6), member('jan-first', 1, 6, 0)],
  );
  assert.deepEqual(ids(home.birthdays), ['jan-first', 'jan', 'dec']);
  assert.deepEqual(home.birthdays[2], {
    assetId: null,
    color1: null,
    day: 25,
    id: 'dec',
    images: { icon: null },
    month: 12,
    name: text('dec'),
  });
  assert.deepEqual(home.sections, ['newCards', 'birthdays']);
  assert.deepEqual(buildHome([], []).sections, []);
});

test('upcoming birthdays wrap around the year and keep 29 February', () => {
  const birthdays = [
    { day: 6, id: 'jan', month: 1 },
    { day: 29, id: 'leap', month: 2 },
    { day: 14, id: 'today', month: 12 },
    { day: 13, id: 'yesterday', month: 12 },
    { day: 25, id: 'dec', month: 12 },
  ];
  assert.deepEqual(
    upcomingBirthdays(birthdays, { day: 14, month: 12, year: 2026 }).map(
      ({ daysLeft, id }) => [id, daysLeft],
    ),
    [
      ['today', 0],
      ['dec', 11],
      ['jan', 23],
    ],
  );
  // 2027 has no 29 February, so the birthday falls on the 28th.
  assert.deepEqual(
    upcomingBirthdays(birthdays, { day: 20, month: 2, year: 2027 }, 10).map(
      ({ daysLeft, id }) => [id, daysLeft],
    ),
    [['leap', 8]],
  );
  assert.deepEqual(
    upcomingBirthdays(birthdays, { day: 20, month: 2, year: 2028 }, 10).map(
      ({ daysLeft, id }) => [id, daysLeft],
    ),
    [['leap', 9]],
  );
  // Past the 28th in a common year, the next one is a year away.
  assert.deepEqual(
    upcomingBirthdays(birthdays, { day: 1, month: 3, year: 2027 }, 10),
    [],
  );
});

const song = (id: string, releasedAt: null | string, order: number) => ({
  atLaunch: releasedAt === null,
  id,
  order,
  releasedAt,
});

test('new songs: those opened within seven days, newest first', () => {
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  const songs = [
    song('launch', null, 1),
    song('old', '2026-11-01T00:00:00.000Z', 2),
    song('week-ago', '2026-12-03T00:00:00.000Z', 3),
    song('batch-a', '2026-12-05T00:00:00.000Z', 4),
    song('batch-b', '2026-12-05T00:00:00.000Z', 5),
    song('later', '2026-12-20T00:00:00.000Z', 6),
  ];
  assert.deepEqual(homeNewSongs(songs, now).openedAt, null);
  assert.deepEqual(ids(homeNewSongs(songs, now).songs), ['batch-b', 'batch-a']);
  // A song opens without a new build, and leaves seven days later.
  assert.deepEqual(
    ids(homeNewSongs(songs, Date.parse('2026-12-20T00:00:00.000Z')).songs),
    ['later'],
  );
});

test('without songs from the last seven days, the latest open day', () => {
  const now = Date.parse('2026-12-20T00:00:00.000Z');
  const songs = [
    song('launch', null, 1),
    song('older', '2026-12-01T02:00:00.000Z', 2),
    // The same day in Japan, the day before in UTC.
    song('day-a', '2026-12-04T16:00:00.000Z', 3),
    song('day-b', '2026-12-05T11:00:00.000Z', 4),
    song('later', '2026-12-25T00:00:00.000Z', 5),
  ];
  assert.deepEqual(homeNewSongs(songs, now), {
    openedAt: '2026-12-05T11:00:00.000Z',
    songs: [songs[3], songs[2]],
  });
  assert.deepEqual(homeNewSongs([song('launch', null, 1)], now), {
    openedAt: null,
    songs: [],
  });
});

test('the new song candidates cover any later time', () => {
  const built = Date.parse('2026-12-10T00:00:00.000Z');
  const songs = [
    song('launch', null, 1),
    song('old', '2026-11-01T00:00:00.000Z', 2),
    song('batch-a', '2026-12-05T00:00:00.000Z', 3),
    song('batch-b', '2026-12-08T00:00:00.000Z', 4),
    song('later', '2026-12-20T00:00:00.000Z', 5),
  ];
  const candidates = newSongCandidates(songs, built);
  assert.deepEqual(ids(candidates), ['later', 'batch-b', 'batch-a']);
  for (const day of [0, 1, 4, 9, 12, 30, 400]) {
    const at = built + day * 86_400_000;
    assert.deepEqual(homeNewSongs(candidates, at), homeNewSongs(songs, at));
  }
  // Nothing within seven days: the latest day's songs stay in.
  assert.deepEqual(
    ids(newSongCandidates(songs, Date.parse('2026-12-17T00:00:00.000Z'))),
    ['later', 'batch-b'],
  );
});

test('home has a new songs section when there are songs', () => {
  const home = buildHome([cardItem('a')], [member('dec', 12, 25)], undefined, {
    now: 0,
    songs: [],
  });
  assert.deepEqual(home.newSongs, []);
  assert.deepEqual(home.sections, ['newCards', 'birthdays']);
});
