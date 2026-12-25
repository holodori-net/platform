import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createDataVersion } from '../src/data-version.ts';

test('a new data version counts once no older answer is kept', async () => {
  let now = 1000;
  let current: () => Promise<string> = async () => 'a';
  const version = createDataVersion(
    { current: () => current(), now: () => now },
    { ttlMs: 60 },
  );
  assert.equal(await version(), 'a');
  current = async () => 'b';
  assert.equal(await version(), undefined);
  now += 59;
  assert.equal(await version(), undefined);
  now += 1;
  assert.equal(await version(), 'b');
  current = () => Promise.reject(new Error('down'));
  assert.equal(await version(), undefined);
});
