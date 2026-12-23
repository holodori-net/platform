import assert from 'node:assert/strict';
import test from 'node:test';

import { memberPictures } from '../src/model/member-assets.ts';

test("the full art is the figure cut out of the game's square", () => {
  const { art } = memberPictures(
    (rule, id, variant) => [rule, id, variant ?? 'default'].join('/'),
    '00015',
    '00015',
  );
  assert.deepEqual(art, { image: 'member-art/00015/trim', thumbnail: null });
});
