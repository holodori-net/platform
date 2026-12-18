import assert from 'node:assert/strict';
import { test } from 'node:test';

import { otherSongTables, slidePreviews } from '../app/utils/music-detail.ts';

const song = (
  id: string,
  characterIds: string[],
  order: number,
  releasedAt: null | string,
) => ({ characterIds, id, order, releasedAt });

test('other songs: one table per singer, newest first, unreleased left out', () => {
  const songs = [
    song('m1', ['a'], 1, null),
    song('m2', ['a'], 2, '2026-01-01T00:00:00Z'),
    song('m3', ['a', 'b'], 3, '2026-01-01T00:00:00Z'),
    song('m4', ['b'], 4, '2027-01-01T00:00:00Z'),
    song('m5', ['a'], 5, '2025-01-01T00:00:00Z'),
  ];
  const tables = otherSongTables(
    { characterIds: ['a', 'b'], id: 'm1' },
    songs,
    Date.parse('2026-06-01T00:00:00Z'),
  );
  assert.deepEqual(
    tables.map((table) => [table.characterId, table.songs.map((s) => s.id)]),
    [
      ['a', ['m3', 'm2', 'm5']],
      ['b', ['m3']],
    ],
  );
});

test('slide previews: 1st, 5th, 10th and 15th, as many as there are', () => {
  assert.deepEqual(slidePreviews(20), [0, 4, 9, 14]);
  assert.deepEqual(slidePreviews(6), [0, 4]);
  assert.deepEqual(slidePreviews(0), []);
});
