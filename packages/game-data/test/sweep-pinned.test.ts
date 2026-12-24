import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { pinnedObjects } from '../src/sweep/pinned.ts';

test('every stored file the apps name in their code is pinned', async () => {
  const apps = new URL('../../../apps/', import.meta.url);
  const named = new Set<string>();
  const skipped = /(?:^|\/)(?:node_modules|dist|test|\.nuxt|\.output)\//;
  for (const file of await readdir(apps, { recursive: true })) {
    if (skipped.test(`${file}/`) || !/\.(?:css|js|mjs|ts|vue)$/.test(file))
      continue;
    const text = await readFile(new URL(file, apps), 'utf8');
    for (const [path] of text.matchAll(
      /objects\/[0-9a-f]{2}\/[0-9a-f]{64}\.[a-z0-9]+/g,
    ))
      named.add(path);
  }
  assert.deepEqual([...named].sort(), [...pinnedObjects].sort());
});
