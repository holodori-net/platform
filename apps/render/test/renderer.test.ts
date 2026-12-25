import type { ShareImage } from '@holodori/og/share-image';
import type { OgNode } from '@holodori/og/templates';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ImageStore } from '../src/renderer.ts';

import { createQueue } from '../src/queue.ts';
import { createRenderer, imageKey } from '../src/renderer.ts';

const tree: OgNode = { props: { children: 'hello' }, type: 'div' };
const site: ShareImage = { kind: 'site', site: 'ja' };

function setup(store?: ImageStore) {
  const calls = { build: 0, draw: 0 };
  const renderer = createRenderer(
    {
      build: async () => {
        calls.build++;
        return tree;
      },
      draw: async () => {
        calls.draw++;
        return {
          jpeg: new Uint8Array([1, 2, 3]),
          timings: { encodeMs: 1, layoutMs: 1, paintMs: 1 },
        };
      },
      log: () => undefined,
      queue: createQueue({ concurrency: 1, maxWaiting: 4, maxWaitMs: 1000 }),
      store,
    },
    { memoryCache: 4 },
  );
  return { calls, renderer };
}

function memoryStore() {
  const objects = new Map<string, Uint8Array>();
  const store: ImageStore = {
    get: async (key) => objects.get(key),
    has: async (key) => objects.has(key),
    put: async (key, bytes) => void objects.set(key, bytes),
  };
  return { objects, store };
}

test('an image is drawn once, then answered from memory', async () => {
  const { calls, renderer } = setup();
  const first = await renderer.render(site, 1);
  const second = await renderer.render(site, 1);
  assert.equal(first.source, 'drawn');
  assert.equal(second.source, 'memory');
  assert.equal(calls.draw, 1);
  assert.equal(first.key, imageKey(tree, 90, 1));
});

test('identical requests at the same time share one drawing', async () => {
  const { calls, renderer } = setup();
  const results = await Promise.all([
    renderer.render(site, 1),
    renderer.render(site, 1),
  ]);
  assert.equal(calls.build, 1);
  assert.equal(calls.draw, 1);
  assert.deepEqual(results[0], results[1]);
});

test('a stored image is not drawn again, and a drawn one is stored', async () => {
  const { objects, store } = memoryStore();
  const key = imageKey(tree, 90, 1);
  objects.set(key, new Uint8Array([9]));
  const { calls, renderer } = setup(store);
  assert.equal((await renderer.render(site, 1)).source, 'store');
  assert.equal(calls.draw, 0);

  const empty = memoryStore();
  const drawn = await setup(empty.store).renderer.render(site, 1);
  assert.equal(drawn.source, 'drawn');
  assert.deepEqual([...empty.objects.keys()], [key]);
});

test('an image of a visitor’s own choice stays out of the store', async () => {
  const { objects, store } = memoryStore();
  const { calls, renderer } = setup(store);
  const compare: ShareImage = {
    game: 'jpn',
    ids: ['a', 'b'],
    kind: 'compare',
    site: 'ja',
    total: 2,
  };
  const download: ShareImage = {
    game: 'jpn',
    id: 'a',
    kind: 'card',
    pick: { bloom: 0, level: 1 },
    site: 'ja',
  };
  assert.equal((await renderer.render(compare, 1)).source, 'drawn');
  assert.equal((await renderer.render(download, 2)).source, 'drawn');
  assert.equal((await renderer.render(download, 2)).source, 'memory');
  assert.equal(calls.draw, 2);
  assert.equal(objects.size, 0);
});

test('prepare draws only what the store lacks', async () => {
  const { objects, store } = memoryStore();
  const { calls, renderer } = setup(store);
  assert.equal((await renderer.prepare(site)).source, 'drawn');
  assert.equal((await renderer.prepare(site)).source, 'store');
  assert.equal(calls.draw, 1);
  assert.equal(objects.size, 1);
});

test('the work stops when the only client leaves', async () => {
  const { calls, renderer } = setup();
  const controller = new AbortController();
  controller.abort(new Error('gone'));
  await assert.rejects(
    renderer.render(site, 1, { signal: controller.signal }),
    /gone/,
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls.draw, 0);
});
