import assert from 'node:assert/strict';
import { test } from 'node:test';

import { characterAliases } from '../src/model/characters.ts';
import { text } from './fixtures.ts';

test('aliases are the short names, English names and search keywords, once each', () => {
  assert.deepEqual(
    characterAliases({
      name: text('ときのそら', 'Tokino Sora'),
      nameEng: 'Tokino Sora',
      searchKeywords: ['ときの そら', 'Tokino Sora'],
      shortName: text('そら', 'Sora'),
      shortNameEng: 'Sora',
    }),
    ['そら', 'Sora', 'ときの そら'],
  );
});

test('a short name that is the full name is not an alias', () => {
  assert.deepEqual(
    characterAliases({
      name: text('ロボ子さん', 'Robocosan'),
      nameEng: 'Robocosan',
      searchKeywords: [],
      shortName: text('ロボ子さん', 'Robocosan'),
      shortNameEng: null,
    }),
    [],
  );
});
