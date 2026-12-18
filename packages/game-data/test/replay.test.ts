import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { listMirrorVersions, sqliteFromTables } from '../src/index.ts';

test('JSON tables become the rows master.sqlite would hold', () => {
  const directory = mkdtempSync(join(tmpdir(), 'holodori-tables-'));
  try {
    mkdirSync(join(directory, 'tables'));
    mkdirSync(join(directory, 'languages', 'jpn'), { recursive: true });
    writeFileSync(
      join(directory, 'tables', 'Card.json'),
      JSON.stringify([
        {
          asset_id: 'asset-1',
          character_id: 'chr-1',
          id: 'card-1',
          not_a_column: true,
          rarity: { name: 'CARD_RARITY_RARITY_5', number: 5 },
        },
      ]),
    );
    writeFileSync(
      join(directory, 'languages', 'jpn', 'LangCard.json'),
      JSON.stringify([{ id: 'la-1', text: 'カード' }]),
    );
    const path = join(directory, 'master.sqlite');
    sqliteFromTables(directory, path);
    const database = new DatabaseSync(path, { readOnly: true });
    try {
      const card = database
        .prepare(
          'select id, rarity, "order", name_lang_id, reward_costume_id from "Card"',
        )
        .get();
      // An enum is its number; a field the JSON leaves out is the default of
      // a required column and null in an optional one.
      assert.deepEqual(
        { ...card },
        {
          reward_costume_id: null,
          id: 'card-1',
          name_lang_id: '',
          order: 0,
          rarity: 5,
        },
      );
      assert.deepEqual(
        { ...database.prepare('select * from "LangCard"').get() },
        { id: 'la-1', language: 'jpn', text: 'カード' },
      );
      // A table without a file is there and empty.
      assert.deepEqual(database.prepare('select * from "Character"').all(), []);
    } finally {
      database.close();
    }
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('the mirror lists each version once, oldest first, at its first commit', async () => {
  const commit = (sha: string, date: string, message: string) => ({
    commit: { committer: { date }, message },
    sha: sha.repeat(40),
  });
  const urls: string[] = [];
  const fetch = (async (url: string) => {
    urls.push(url);
    return Response.json([
      commit('d', '2026-09-10T00:00:00Z', 'chore(data): publish v2'),
      commit('c', '2026-09-09T22:19:31+08:00', 'chore(data): publish v2'),
      commit('b', '2026-09-08T00:00:00Z', 'ci: run check per 3 hrs'),
      commit('a', '2026-09-03T00:00:00Z', 'chore(data): publish v1'),
    ]);
  }) as typeof globalThis.fetch;
  assert.deepEqual(await listMirrorVersions(fetch, 'owner/mirror'), [
    {
      firstSeenAt: '2026-09-03T00:00:00.000Z',
      masterVersion: 'v1',
      revision: 'a'.repeat(40),
    },
    {
      firstSeenAt: '2026-09-09T14:19:31.000Z',
      masterVersion: 'v2',
      revision: 'c'.repeat(40),
    },
  ]);
  assert.deepEqual(urls, [
    'https://api.github.com/repos/owner/mirror/commits?per_page=100&page=1',
  ]);
});
