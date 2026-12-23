import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  rankSongs,
  resolveHits,
  searchMembers,
  singerLine,
} from '../app/utils/site-search.ts';

const roster = {
  groups: [
    { characterIds: ['chr-2'], name: 'Later', order: 2 },
    { characterIds: ['chr-1', 'chr-2'], name: 'First', order: 1 },
  ],
  members: [
    { color1: 'ff0000', id: 'chr-1', images: { icon: 'a.webp' }, name: 'One' },
    { color1: null, id: 'chr-2', name: 'Two' },
    { color1: null, id: 'chr-3', name: 'Three' },
  ],
};

test('members carry their first group by order, and their icon', () => {
  const members = searchMembers(roster);
  assert.deepEqual(members.get('chr-1'), {
    color: 'ff0000',
    group: 'First',
    icon: 'a.webp',
    id: 'chr-1',
    name: 'One',
  });
  assert.equal(members.get('chr-2')?.group, 'First');
  assert.equal(members.get('chr-3')?.group, null);
  assert.equal(members.get('chr-3')?.icon, null);
});

test('members outside the playable roster are left out', () => {
  const members = searchMembers({
    ...roster,
    members: [
      ...roster.members,
      { color1: null, id: 'chr-4', isPlayable: false, name: 'Four' },
    ],
  });
  assert.equal(members.has('chr-4'), false);
  assert.equal(members.size, 3);
});

test('hits keep their order, with an exactly named card first', () => {
  const cards = new Map([
    ['a', { name: 'Snow Party' }],
    ['b', { name: 'Snow' }],
    ['c', { name: 'Snow Day' }],
  ]);
  const found = resolveHits(
    [
      { id: 'a', kind: 'card' },
      { id: 'chr-2', kind: 'member' },
      { id: 'b', kind: 'card' },
      { id: 'c', kind: 'card' },
      { id: 'chr-1', kind: 'member' },
    ],
    ' snow ',
    searchMembers(roster),
    cards,
  );
  assert.deepEqual(
    found.cards.map((card) => card.name),
    ['Snow', 'Snow Party', 'Snow Day'],
  );
  assert.deepEqual(
    found.members.map((member) => member.id),
    ['chr-2', 'chr-1'],
  );
});

test('hits that the lists do not hold are left out', () => {
  const found = resolveHits(
    [
      { id: 'gone', kind: 'card' },
      { id: 'chr-9', kind: 'member' },
    ],
    'x',
    searchMembers(roster),
    new Map<string, { name: string }>(),
  );
  assert.deepEqual(found, { cards: [], members: [] });
});

const song = (
  id: string,
  releasedAt: null | string,
  order: number,
  singerType = 'solo',
) => ({ atLaunch: releasedAt === null, id, order, releasedAt, singerType });

test('songs rank by title, then solo then group singers, then newest', () => {
  const songs = new Map(
    [
      song('old-title', '2026-01-01T00:00:00.000Z', 1),
      song('group', '2026-12-01T00:00:00.000Z', 2, 'group'),
      song('solo-old', '2026-02-01T00:00:00.000Z', 3),
      song('solo-new', '2026-11-01T00:00:00.000Z', 4),
      song('writer', '2026-12-05T00:00:00.000Z', 5),
      song('launch', null, 6),
      song('upcoming', '2027-01-01T00:00:00.000Z', 7),
    ].map((item) => [item.id, item]),
  );
  const ranked = rankSongs(
    [
      { fields: ['credit'], id: 'writer', kind: 'song' },
      { fields: ['member'], id: 'group', kind: 'song' },
      { fields: ['member'], id: 'solo-old', kind: 'song' },
      { fields: ['group', 'member'], id: 'solo-new', kind: 'song' },
      { fields: ['name', 'member'], id: 'old-title', kind: 'song' },
      { fields: ['member'], id: 'launch', kind: 'song' },
      { fields: ['name'], id: 'upcoming', kind: 'song' },
      { fields: ['name'], id: 'gone', kind: 'song' },
      { fields: ['name'], id: 'chr-1', kind: 'member' },
    ],
    songs,
    Date.parse('2026-12-10T00:00:00.000Z'),
  );
  assert.deepEqual(
    ranked.map((item) => item.id),
    ['old-title', 'solo-new', 'solo-old', 'launch', 'group', 'writer'],
  );
});

test('a song is sung by up to three named members, else by its credit', () => {
  const members = new Map([
    ['a', { name: 'A' }],
    ['b', { name: 'B' }],
    ['c', { name: 'C' }],
    ['d', { name: 'D' }],
  ]);
  assert.equal(
    singerLine({ characterIds: ['a', 'b'], singer: 'Duo' }, members, 'ja'),
    'A、B',
  );
  assert.equal(
    singerLine({ characterIds: ['a', 'b'], singer: 'Duo' }, members, 'en'),
    'A, B',
  );
  assert.equal(
    singerLine(
      { characterIds: ['a', 'b', 'c', 'd'], singer: 'Four' },
      members,
      'ja',
    ),
    'Four',
  );
  assert.equal(
    singerLine(
      { characterIds: [], singer: 'hololive IDOL PROJECT' },
      members,
      'ja',
    ),
    'hololive IDOL PROJECT',
  );
});
