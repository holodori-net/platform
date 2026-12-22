import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  changedIds,
  changeGroups,
  isShown,
  isSongGroup,
  readShown,
  type VersionEntry,
  type VersionsResponse,
} from '../app/utils/changelog.ts';

const entry = (
  changes: VersionEntry['changes'],
  masterVersion = 'abc',
): VersionEntry => ({
  builtAt: '2026-12-14T09:10:52.933Z',
  cards: 215,
  changes,
  masterVersion,
  music: 250,
});

test('changeGroups keeps the non-empty groups in reading order', () => {
  assert.deepEqual(
    changeGroups(
      entry({
        cards: { added: ['a'], changed: [], removed: ['r1', 'r2'] },
        music: null,
      }),
    ),
    [
      { ids: ['a'], kind: 'added' },
      { ids: ['r1', 'r2'], kind: 'removed' },
    ],
  );
});

test('changeGroups tells no comparison from no changes', () => {
  assert.equal(changeGroups(entry(null)), null);
  assert.deepEqual(
    changeGroups(
      entry({ cards: { added: [], changed: [], removed: [] }, music: null }),
    ),
    [],
  );
});

test('songs have rows of their own beside the cards', () => {
  assert.deepEqual(
    changeGroups(
      entry({
        cards: { added: ['a'], changed: ['b'], removed: [] },
        music: { added: ['s1'], removed: ['s2'] },
      }),
    )?.map((group) => [group.kind, group.ids, isSongGroup(group)]),
    [
      ['added', ['a'], false],
      ['songsAdded', ['s1'], true],
      ['changed', ['b'], false],
      ['songsRemoved', ['s2'], true],
    ],
  );
});

test('changedIds lists each mentioned card and song once', () => {
  const cards = { added: ['a'], changed: ['b'], removed: [] };
  const ids = changedIds([
    entry({ cards, music: { added: ['s1'], removed: [] } }),
    entry(null),
    entry({
      cards: { added: [], changed: ['a', 'c'], removed: ['b'] },
      music: { added: ['s2'], removed: ['s1'] },
    }),
  ]);
  assert.deepEqual([...ids.cards], ['a', 'b', 'c']);
  assert.deepEqual([...ids.songs], ['s1', 's2']);
});

test('isShown leaves out versions that changed nothing, not first versions', () => {
  const empty = { cards: { added: [], changed: [], removed: [] }, music: null };
  assert.equal(isShown(entry(empty)), false);
  assert.equal(isShown(entry(null)), true);
  assert.equal(
    isShown(entry({ ...empty, music: { added: ['s'], removed: [] } })),
    true,
  );
  assert.equal(
    isShown(
      entry({ cards: { added: [], changed: ['c'], removed: [] }, music: null }),
    ),
    true,
  );
});

test('readShown reads on until enough versions are shown', async () => {
  const empty = { cards: { added: [], changed: [], removed: [] }, music: null };
  const added = {
    cards: { added: ['a'], changed: [], removed: [] },
    music: null,
  };
  // Pages of three: one shown version each, then an end.
  const pages: Record<string, VersionsResponse> = {
    first: {
      nextCursor: 'p2',
      versions: [entry(added, '1'), entry(empty, '2'), entry(empty, '3')],
    },
    p2: {
      nextCursor: 'p3',
      versions: [entry(empty, '4'), entry(added, '5'), entry(empty, '6')],
    },
    p3: { nextCursor: null, versions: [entry(added, '7')] },
  };
  const read = (cursor?: string) => Promise.resolve(pages[cursor ?? 'first']!);
  const two = await readShown(read, undefined, 2);
  assert.deepEqual(
    two.versions.map((version) => version.masterVersion),
    ['1', '5'],
  );
  assert.equal(two.nextCursor, 'p3');
  const rest = await readShown(read, 'p3', 2);
  assert.deepEqual(rest, { nextCursor: null, versions: [entry(added, '7')] });
  // A page limit stops a long run of versions that changed nothing.
  assert.equal((await readShown(read, undefined, 5, 1)).nextCursor, 'p2');
});
