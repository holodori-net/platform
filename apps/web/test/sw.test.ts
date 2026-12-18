import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(
  new URL('../public/sw.js', import.meta.url),
  'utf8',
);
const assets = 'https://assets.example';

type Fetch = (url: string) => Promise<Response>;

/** Runs the worker with a fake network and cache; returns its fetch handler. */
function worker(
  network: Fetch,
  timers: { delays: number[]; held?: (() => void)[] },
) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const stored = new Map<string, Response>();
  const cache = {
    delete: async (key: string) => stored.delete(key),
    keys: async () => [...stored.keys()].map((url) => ({ url })),
    match: async (key: string) => stored.get(key)?.clone(),
    put: async (key: string, response: Response) => {
      stored.set(key, response);
    },
  };
  // A clock that moves only when the worker waits.
  let now = 0;
  const context = {
    Blob,
    caches: { match: cache.match, open: async () => cache },
    clearTimeout: () => {},
    Date: { now: () => now },
    fetch: (url: string) => network(String(url)),
    Headers,
    Promise,
    Request,
    Response,
    self: {
      addEventListener: (type: string, listener: (event: unknown) => void) => {
        listeners[type] = listener;
      },
      location: {
        href: `https://site.example/sw.js?v=1&assets=${encodeURIComponent(assets)}`,
        origin: 'https://site.example',
      },
    },
    Set,
    setTimeout: (callback: () => void, ms: number) => {
      // The trim timer is not part of these tests.
      if (ms === 5000) return 0;
      timers.delays.push(ms);
      const fire = () => {
        now += ms;
        callback();
      };
      if (timers.held) timers.held.push(fire);
      else queueMicrotask(fire);
      return 0;
    },
    URL,
  };
  vm.runInNewContext(source, context);
  return (url: string, { answered = true } = {}) => {
    let answer: Promise<Response> | undefined;
    listeners.fetch!({
      request: new Request(url),
      respondWith: (response: Promise<Response>) => {
        answer = response;
      },
    });
    assert.equal(
      Boolean(answer),
      answered,
      `the worker ${answered ? 'answers' : 'leaves'} ${url}`,
    );
    return answer!;
  };
}

const image = () =>
  new Response(new Uint8Array([1, 2, 3]), {
    headers: { 'Content-Type': 'image/webp' },
  });

test('the worker asks the asset host for a few images at a time', async () => {
  let open = 0;
  let most = 0;
  const handle = worker(
    async () => {
      open++;
      most = Math.max(most, open);
      await new Promise((resolve) => setImmediate(resolve));
      open--;
      return image();
    },
    { delays: [] },
  );
  const answers = await Promise.all(
    Array.from({ length: 40 }, (_, index) =>
      handle(`${assets}/objects/aa/${index}.webp`),
    ),
  );
  assert.ok(answers.every((response) => response.ok));
  assert.equal(most, 16);
});

test('movies and sounds are left to the browser, which asks in ranges', () => {
  const handle = worker(async () => image(), { delays: [] });
  handle(`${assets}/objects/aa/movie.webm`, { answered: false });
  handle(`${assets}/objects/bb/voice.flac`, { answered: false });
  handle(`${assets}/objects/dd/song.m4a`, { answered: false });
  handle(`${assets}/objects/cc/card.webp`);
});

test('the worker asks again while the asset host is busy', async () => {
  const timers = { delays: [] as number[] };
  let calls = 0;
  const handle = worker(async () => {
    calls++;
    if (calls === 1) throw new TypeError('Failed to fetch');
    if (calls === 2) return new Response('busy', { status: 429 });
    return image();
  }, timers);
  const response = await handle(`${assets}/objects/aa/one.webp`);
  assert.equal(response.status, 200);
  assert.equal(calls, 3);
  assert.deepEqual(timers.delays, [1000, 3000]);
});

test('a busy answer holds back the other requests too', async () => {
  const timers = { delays: [] as number[], held: [] as (() => void)[] };
  let calls = 0;
  const handle = worker(async () => {
    calls++;
    return calls === 1 ? new Response('busy', { status: 429 }) : image();
  }, timers);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const first = handle(`${assets}/objects/aa/first.webp`);
  await settle();
  assert.equal(calls, 1);
  assert.deepEqual(timers.delays, [1000]);
  // A request that comes in during the pause waits too.
  const second = handle(`${assets}/objects/aa/second.webp`);
  await settle();
  assert.equal(calls, 1);
  assert.deepEqual(timers.delays, [1000, 1000]);
  for (const fire of timers.held.splice(0)) fire();
  timers.held = undefined;
  assert.equal((await first).status, 200);
  assert.equal((await second).status, 200);
  assert.equal(calls, 3);
});

test('the worker gives up after its retries and keeps a missing image missing', async () => {
  const timers = { delays: [] as number[] };
  let calls = 0;
  const busy = worker(async () => {
    calls++;
    return new Response('bad gateway', { status: 502 });
  }, timers);
  assert.equal((await busy(`${assets}/objects/aa/two.webp`)).status, 502);
  assert.equal(calls, 4);

  calls = 0;
  const missing = worker(async () => {
    calls++;
    return new Response('not found', { status: 404 });
  }, timers);
  assert.equal((await missing(`${assets}/objects/aa/three.webp`)).status, 404);
  assert.equal(calls, 1);
});
