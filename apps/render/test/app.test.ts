import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AppDeps } from '../src/app.ts';

import { createApp } from '../src/app.ts';
import { createQueue, QueueFullError } from '../src/queue.ts';
import { ApiError } from '../src/sources.ts';

function app(render: AppDeps['render']) {
  const requests: Parameters<AppDeps['render']>[] = [];
  const instance = createApp({
    dataVersion: async () => 'abcdefghijklmnop',
    log: () => undefined,
    queue: createQueue({ concurrency: 1, maxWaiting: 1, maxWaitMs: 1000 }),
    render: (...args) => {
      requests.push(args);
      return render(...args);
    },
    revision: '0123456789',
  });
  return { instance, requests };
}

const ok: AppDeps['render'] = async () => ({
  bytes: new Uint8Array([0xff, 0xd8]),
  key: 'abc',
  source: 'drawn',
});

test('serves an image at the website path, long-cached when versioned', async () => {
  const { instance, requests } = app(ok);
  const response = await instance.request(
    '/og/ja/jpn/card/card-1.jpg?v=abcdefghijkl.0123456',
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/jpeg');
  assert.equal(
    response.headers.get('cache-control'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(response.headers.get('etag'), '"abc"');
  assert.equal(
    response.headers.get('cache-tag'),
    null,
    'versioned: never purged',
  );
  assert.deepEqual(requests[0]?.slice(0, 2), [
    { game: 'jpn', id: 'card-1', kind: 'card', site: 'ja' },
    1,
  ]);
  assert.equal(requests[0]?.[2].priority, 'preview');
});

test('the download is drawn at twice the size, after previews', async () => {
  const { instance, requests } = app(ok);
  const response = await instance.request(
    '/og/ja/jpn/card/card-1.jpg?lv=80&bloom=5',
  );
  assert.equal(response.status, 200);
  assert.deepEqual(requests[0]?.slice(0, 2), [
    {
      game: 'jpn',
      id: 'card-1',
      kind: 'card',
      pick: { bloom: 5, level: 80 },
      site: 'ja',
      theme: { member: null, mode: 'light' },
    },
    2,
  ]);
  assert.equal(requests[0]?.[2].priority, 'download');
  // Unversioned: it follows the data, so a data release purges it by tag.
  assert.equal(
    response.headers.get('cache-control'),
    'public, max-age=86400, s-maxage=604800',
  );
  assert.equal(response.headers.get('cache-tag'), 'holodori-latest');
  assert.equal(
    (await instance.request('/og/ja/jpn/card/card-1.jpg?lv=x&bloom=5')).status,
    400,
  );
});

test('the download takes the theme the query names', async () => {
  const { instance, requests } = app(ok);
  const theme = async (query: string) => {
    await instance.request(`/og/ja/jpn/card/card-1.jpg?lv=1&bloom=0${query}`);
    const image = requests.at(-1)?.[0];
    return image?.kind === 'card' ? image.theme : undefined;
  };
  assert.deepEqual(await theme('&theme=chr-04010&mode=dark'), {
    member: 'chr-04010',
    mode: 'dark',
  });
  assert.deepEqual(await theme('&mode=dark'), { member: null, mode: 'dark' });
  // A theme it cannot name: the site's own light one, whatever the mode.
  assert.deepEqual(await theme('&theme=../x&mode=dark'), {
    member: null,
    mode: 'light',
  });
  assert.deepEqual(await theme('&mode=sepia'), { member: null, mode: 'light' });
});

test('an address of another version is cached for a short while only', async () => {
  const { instance } = app(ok);
  const cached = async (path: string) =>
    (await instance.request(path)).headers.get('cache-control');
  const short = 'public, max-age=300';
  const long = 'public, max-age=31536000, immutable';
  const card = '/og/ja/jpn/card/card-1.jpg';
  // A page of a newer release or newer data, and an old post.
  assert.equal(await cached(`${card}?v=abcdefghijkl.9999999`), short);
  assert.equal(await cached(`${card}?v=bbbbbbbbbbbb.0123456`), short);
  assert.equal(await cached(`${card}?v=x`), short);
  assert.equal(
    await cached(`${card}?lv=1&bloom=0&v=abcdefghijkl.0123456`),
    long,
  );
  // The site image does not depend on the data.
  assert.equal(await cached('/og/ja/site.jpg?v=0123456'), long);
});

test('unknown paths are 404 and a busy service says 503', async () => {
  assert.equal((await app(ok).instance.request('/og/xx/site.jpg')).status, 404);
  const busy = app(async () => {
    throw new QueueFullError('full');
  });
  const response = await busy.instance.request('/og/ja/site.jpg');
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('retry-after'), '5');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('any page may read the images, with one answer for every origin', async () => {
  for (const origin of ['https://www.holodori.net', undefined]) {
    const response = await app(ok).instance.request('/og/ja/site.jpg', {
      headers: origin ? { origin } : {},
    });
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.equal(response.headers.get('vary'), null);
  }
});

test('an API that cannot be reached answers 503', async () => {
  const down = app(() => Promise.reject(new ApiError('http://api/meta', 503)));
  const response = await down.instance.request('/og/ja/site.jpg');
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('retry-after'), '5');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});
