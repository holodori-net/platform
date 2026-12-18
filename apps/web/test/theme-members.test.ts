import assert from 'node:assert/strict';
import { test } from 'node:test';

import { memberMatches, themeMembers } from '../app/utils/theme-members.ts';

const roster = {
  groups: [
    { characterIds: ['chr-2', 'chr-9'], id: 'grp-b', name: 'GAMERS', order: 2 },
    { characterIds: ['chr-1', 'chr-2'], id: 'grp-a', name: '0期生', order: 1 },
    { characterIds: ['chr-9'], id: 'grp-c', name: 'Myth', order: 3 },
  ],
  members: [
    {
      aliases: ['Korone', 'ころね'],
      color1: 'FFCD28',
      id: 'chr-2',
      images: { icon: 'objects/2.webp' },
      name: '戌神沁音',
      order: 20,
      shortName: '沁音',
    },
    { color1: 'FF909E', id: 'chr-1', name: '櫻巫女', order: 10 },
    {
      color1: 'F8DB92',
      id: 'chr-9',
      isPlayable: false,
      name: 'Watson Amelia',
      order: 30,
    },
  ],
  themes: [{ id: 'chr-1' }, { id: 'chr-2' }, { id: 'chr-9' }],
};

test('themeMembers lists playable themed members in order with their first group', () => {
  const { groups, members } = themeMembers(roster);
  assert.deepEqual(
    members.map((member) => [member.id, member.group?.name, member.icon]),
    [
      ['chr-1', '0期生', null],
      ['chr-2', '0期生', 'objects/2.webp'],
    ],
  );
  assert.deepEqual(
    groups.map((group) => group.name),
    ['0期生', 'GAMERS'],
  );
});

test('memberMatches looks in every name, whatever the case', () => {
  const korone = themeMembers(roster).members[1]!;
  assert.equal(memberMatches(korone, ''), true);
  assert.equal(memberMatches(korone, ' korone '), true);
  assert.equal(memberMatches(korone, 'ころ'), true);
  assert.equal(memberMatches(korone, '沁'), true);
  assert.equal(memberMatches(korone, 'miko'), false);
});
