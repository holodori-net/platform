import type { S3Client } from '@holodori/core';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createApp } from '../src/app.ts';
import { createDataStore } from '../src/store.ts';

const text = (jpn: string, eng = '') => ({
  chs: '',
  cht: '',
  eng,
  ind: '',
  jpn,
  kor: '',
});

// mv1 is a version of the earlier file format, which the API still serves.
const formatOf = (masterVersion: string) => (masterVersion === 'mv1' ? 1 : 2);

const meta = (masterVersion: string, cards: number) => ({
  assetRevision: '100-7',
  builtAt: '2026-12-14T00:00:00.000Z',
  counts: { cards, groups: 1, members: 2 },
  gameLocales: ['jpn', 'eng', 'ind', 'kor', 'cht', 'chs'],
  masterVersion,
  // Data of the earlier format was built before the path was recorded.
  ...(masterVersion === 'mv1'
    ? {}
    : { rarityAnimation: 'objects/05/star.webp' }),
  schemaVersion: formatOf(masterVersion),
  versionCode: 100,
});

const envelope = (masterVersion: string, body: object) => ({
  masterVersion,
  schemaVersion: formatOf(masterVersion),
  ...body,
});

function data(): Record<string, unknown> {
  const cards = [
    { characterId: 'chr-1', id: 'card-a', name: text('エー', 'A') },
    { characterId: 'chr-2', id: 'card-b', name: text('ビー') },
    { characterId: 'chr-1', id: 'card-c', name: text('シー', 'C') },
  ];
  return {
    'data/current.json': {
      assetRevision: '100-7',
      builtAt: '2026-12-14T00:00:00.000Z',
      masterVersion: 'mv2',
      previous: 'mv1',
      schemaVersion: 2,
      versionCode: 100,
    },
    'data/mv1/cards.json': envelope('mv1', { cards: cards.slice(0, 1) }),
    'data/mv1/meta.json': meta('mv1', 1),
    'data/mv2/cards.json': envelope('mv2', {
      cards,
      connectEffects: {},
      connectExtents: {},
      costumes: {},
      searchTextByCardId: { 'card-a': 'エー\na', 'card-b': 'ビー' },
      skills: {},
      skillTexts: {
        'card-a': { leader: text('リーダー', 'Leader') },
        'card-b': { leader: null },
      },
    }),
    'data/mv2/cards/card-a.json': envelope('mv2', {
      card: cards[0],
    }),
    'data/mv2/home.json': envelope('mv2', {
      birthdays: [{ day: 15, id: 'chr-1', month: 5, name: text('一', 'One') }],
      newCards: { addedAt: null, cards: cards.slice(2) },
      sections: ['newCards', 'birthdays'],
    }),
    'data/mv2/gachas.json': envelope('mv2', {
      gachas: [
        {
          cardIds: ['card-a'],
          endAt: null,
          id: 'gacha-1',
          name: text('ガチャ', 'Gacha'),
          pickupCardIds: [],
          startAt: null,
        },
      ],
    }),
    'data/mv2/members.json': envelope('mv2', {
      groups: [],
      members: [
        { id: 'chr-1', name: text('一', 'One') },
        { id: 'chr-2', name: text('二', 'Two') },
      ],
      themes: [{ color1: '#fff', id: 'chr-1' }],
    }),
    'data/mv2/members/chr-1/profile.json': envelope('mv2', {
      comment: text('やあ', 'Hi'),
      songs: [],
    }),
    'data/mv2/members/chr-1/voices.json': envelope('mv2', {
      exchanges: [],
      voices: [{ id: 'cv-1', text: text('声', 'Voice'), textJa: '声' }],
    }),
    'data/mv2/members/chr-1/pictures.json': envelope('mv2', {
      stickers: { join: [{ image: text('ja.webp', 'en.webp') }] },
    }),
    'data/mv2/meta.json': meta('mv2', 3),
    'data/mv2/music.json': envelope('mv2', {
      music: [{ id: 'm0001', title: text('曲', 'Song') }],
    }),
    'data/mv2/music/m0001.json': envelope('mv2', {
      media: { live: null, mv: null, slides: [] },
      music: { id: 'm0001', title: text('曲', 'Song') },
      scoring: {},
    }),
    'data/mv2/music/m0001/expert.json': envelope('mv2', {
      notes: [[0, 0, 4, 0]],
      version: 2,
    }),
    'data/mv2/themes.json': envelope('mv2', {
      themes: {
        'chr-1': {
          dark: { canvas: '#111111', text: '#eeeeee' },
          light: { canvas: '#ffffff', text: '#222222' },
        },
        'chr-2': {
          dark: { canvas: '#000000', text: '#ffffff' },
          light: { canvas: '#fafafa', text: '#000000' },
        },
      },
    }),
    'data/mv2/search.json': envelope('mv2', {
      documents: [{ id: 'member:chr-1', name: '一\nOne' }],
    }),
    'data/versions.json': {
      schemaVersion: 1,
      versions: Array.from({ length: 25 }, (_, index) => ({
        assetRevision: null,
        builtAt: '2026-12-14T00:00:00.000Z',
        cards: 3,
        // Only the newest entry was built since changes are recorded.
        ...(index === 0
          ? { changes: { cards: { added: ['c'], changed: [], removed: [] } } }
          : {}),
        masterVersion: `mv${25 - index}`,
        versionCode: 100,
      })),
    },
  };
}

function memoryS3(
  objects: Record<string, unknown>,
): S3Client & { gets: number } {
  const client = {
    async get(_bucket: string, key: string) {
      client.gets++;
      const value = objects[key];
      return value === undefined
        ? undefined
        : {
            body: new TextEncoder().encode(JSON.stringify(value)),
            contentType: 'application/json',
            etag: undefined,
          };
    },
    gets: 0,
    async has(_bucket: string, key: string) {
      return key in objects;
    },
    async delete() {},
    async *list() {},
    async put() {},
  };
  return client;
}

async function setup(objects = data(), load = true) {
  const s3 = memoryS3(objects);
  const store = createDataStore(
    { bucket: 'pipeline', log: () => {}, s3 },
    { now: () => new Date('2026-12-14T01:00:00.000Z') },
  );
  if (load) await store.refresh();
  return { app: createApp({ revision: 'test', store }), objects, s3, store };
}

/** The fields these tests read from responses. */
interface Body {
  assetRevision: null | string;
  birthdays: { name: unknown }[];
  card: { name: unknown };
  cardIds: string[];
  cards: { id: string; name: unknown }[];
  counts: unknown;
  documents: { name: string }[];
  error: { code: string };
  masterVersion: string;
  member: { name: unknown };
  members: { name: unknown }[];
  newCards: { cards: { name: unknown }[] };
  nextCursor: null | string;
  rarityAnimation: null | string;
  revision: string;
  schemaVersion?: number;
  searchTextByCardId: Record<string, string>;
  skillTexts: Record<string, { leader: unknown }>;
  status: string;
  theme: { color1: string };
  themes: Record<string, { light: { canvas: string } }>;
  versions: unknown[];
}

const json = async (res: Response) => (await res.json()) as Body;

test('healthz reports the revision and loaded version, uncached', async () => {
  const { app } = await setup();
  const res = await app.request('/api/v1/healthz');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await json(res);
  assert.equal(body.status, 'ok');
  assert.equal(body.revision, 'test');
  assert.equal(body.masterVersion, 'mv2');
});

test('any origin may read the API, with one header for every origin', async () => {
  const { app } = await setup();
  const origin = { Origin: 'https://next.holodori.net' };
  for (const path of ['/api/v1/meta', '/api/v1/cards?game=nope']) {
    const res = await app.request(path, { headers: origin });
    assert.equal(res.headers.get('access-control-allow-origin'), '*', path);
    assert.equal(res.headers.get('vary'), null, path);
  }
  const preflight = await app.request('/api/v1/cards', {
    headers: { ...origin, 'Access-Control-Request-Method': 'GET' },
    method: 'OPTIONS',
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  assert.equal(
    preflight.headers.get('access-control-allow-methods'),
    'GET,HEAD',
  );
});

test('data endpoints answer 503 before the first load', async () => {
  const { app } = await setup(data(), false);
  const res = await app.request('/api/v1/cards');
  assert.equal(res.status, 503);
  assert.equal((await json(res)).error.code, 'not_ready');
  assert.equal((await app.request('/api/v1/healthz')).status, 200);
});

test('meta reports the live version', async () => {
  const { app } = await setup();
  const res = await app.request('/api/v1/meta');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=60');
  assert.equal(res.headers.get('cache-tag'), 'holodori-latest');
  const body = await json(res);
  assert.equal(body.masterVersion, 'mv2');
  assert.equal(body.assetRevision, '100-7');
  assert.deepEqual(body.counts, { cards: 3, groups: 1, members: 2 });
  assert.equal(body.rarityAnimation, 'objects/05/star.webp');
});

test('cards project texts to the game locale, falling back to jpn', async () => {
  const { app } = await setup();
  const body = await json(await app.request('/api/v1/cards?game=eng'));
  assert.equal(body.masterVersion, 'mv2');
  assert.equal(body.schemaVersion, undefined);
  assert.deepEqual(
    body.cards.map((card) => card.name),
    ['A', 'ビー', 'C'],
  );
  const all = await json(await app.request('/api/v1/cards?game=all'));
  assert.deepEqual(all.cards[0]?.name, text('エー', 'A'));
});

test('cards with ids keep the given order and skip unknown ids', async () => {
  const { app } = await setup();
  const body = await json(
    await app.request('/api/v1/cards?ids=card-c,nope,card-a'),
  );
  assert.deepEqual(
    body.cards.map((card) => card.id),
    ['card-c', 'card-a'],
  );
});

test('cards with ids narrow the sections keyed by card id', async () => {
  const { app } = await setup();
  const body = await json(await app.request('/api/v1/cards?ids=card-a'));
  assert.deepEqual(Object.keys(body.skillTexts), ['card-a']);
  assert.deepEqual(Object.keys(body.searchTextByCardId), ['card-a']);
});

test('fields selects the sections of the card list', async () => {
  const { app } = await setup();
  const sections = async (query: string) =>
    Object.keys(await json(await app.request(`/api/v1/cards${query}`))).sort();
  const version = ['assetRevision', 'masterVersion'];
  assert.deepEqual(
    await sections('?fields=cards'),
    [...version, 'cards'].sort(),
  );
  assert.deepEqual(
    await sections('?fields=skillText,connect'),
    [
      ...version,
      'cards',
      'connectEffects',
      'connectExtents',
      'skillTexts',
    ].sort(),
  );
  assert.equal((await sections('')).length, 9);
  const texts = await json(
    await app.request('/api/v1/cards?fields=skillText&game=eng'),
  );
  assert.equal(texts.skillTexts['card-a']?.leader, 'Leader');
  assert.equal(texts.skillTexts['card-b']?.leader, null);
  const bad = await app.request('/api/v1/cards?fields=skillText,nope');
  assert.equal(bad.status, 400);
  assert.equal((await json(bad)).error.code, 'invalid_fields');
});

test('home is projected to the game locale', async () => {
  const { app } = await setup();
  const res = await app.request('/api/v1/home?mv=mv2&game=eng');
  assert.equal(
    res.headers.get('cache-control'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(res.headers.get('cache-tag'), null, 'versioned: never purged');
  const body = await json(res);
  assert.equal(body.masterVersion, 'mv2');
  assert.deepEqual(
    body.newCards.cards.map((card) => card.name),
    ['C'],
  );
  assert.equal(body.birthdays[0]?.name, 'One');
});

test('the search index keeps every locale', async () => {
  const { app } = await setup();
  const res = await app.request('/api/v1/search-index?mv=mv2&game=eng');
  assert.equal(
    res.headers.get('cache-control'),
    'public, max-age=31536000, immutable',
  );
  const body = await json(res);
  assert.equal(body.masterVersion, 'mv2');
  assert.equal(body.documents[0]?.name, '一\nOne');
});

test('themes are served as tokens and as CSS', async () => {
  const { app } = await setup();
  const tokens = await json(await app.request('/api/v1/themes'));
  assert.equal(tokens.masterVersion, 'mv2');
  assert.equal(tokens.themes['chr-2']?.light.canvas, '#fafafa');

  const one = await app.request('/api/v1/themes/chr-1.css?mv=mv2');
  assert.equal(one.status, 200);
  assert.equal(one.headers.get('content-type'), 'text/css; charset=utf-8');
  assert.equal(
    one.headers.get('cache-control'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(one.headers.get('access-control-allow-origin'), '*');
  const css = await one.text();
  assert.match(css, /^\/\* holodori themes, masterVersion mv2 \*\/\n/);
  assert.match(css, /\[data-theme='chr-1-light'\] \{\n {2}--canvas: #ffffff;/);
  assert.match(css, /\[data-theme='chr-1-dark'\] \{\n {2}--canvas: #111111;/);
  assert.doesNotMatch(css, /chr-2/);

  const all = await (await app.request('/api/v1/themes.css')).text();
  assert.match(all, /chr-1-light/);
  assert.match(all, /chr-2-dark/);
});

test('an unknown theme or a path that is not a stylesheet is 404', async () => {
  const { app } = await setup();
  const res = await app.request('/api/v1/themes/chr-9.css');
  assert.equal(res.status, 404);
  assert.equal((await json(res)).error.code, 'theme_not_found');
  for (const path of ['/api/v1/themes/chr-1', '/api/v1/themes/__proto__.css'])
    assert.equal((await app.request(path)).status, 404, path);
});

test('a version built before home and search existed answers 404', async () => {
  const { app } = await setup();
  for (const path of [
    '/api/v1/home?mv=mv1',
    '/api/v1/search-index?mv=mv1',
    '/api/v1/themes.css?mv=mv1',
  ]) {
    const res = await app.request(path);
    assert.equal(res.status, 404, path);
    assert.equal((await json(res)).error.code, 'not_found', path);
  }
});

test('the cache depends on mv: latest, live or old', async () => {
  const { app } = await setup();
  const cache = async (query: string) =>
    (await app.request(`/api/v1/cards${query}`)).headers.get('cache-control');
  assert.equal(await cache(''), 'public, max-age=60');
  assert.equal(await cache('?mv=mv2'), 'public, max-age=31536000, immutable');
  assert.equal(await cache('?mv=mv1'), 'public, max-age=3600');
  const old = await json(await app.request('/api/v1/cards?mv=mv1'));
  assert.equal(old.masterVersion, 'mv1');
  assert.equal(old.cards.length, 1);
});

test('an unknown mv or locale is an error', async () => {
  const { app } = await setup();
  const res = await app.request('/api/v1/cards?mv=mv9');
  assert.equal(res.status, 404);
  assert.equal((await json(res)).error.code, 'version_not_found');
  const bad = await app.request('/api/v1/cards?game=fra');
  assert.equal(bad.status, 400);
  assert.equal((await json(bad)).error.code, 'invalid_game');
});

test('card detail, and 404 for an unknown card', async () => {
  const { app } = await setup();
  const body = await json(await app.request('/api/v1/cards/card-a?game=eng'));
  assert.equal(body.card.name, 'A');
  const res = await app.request('/api/v1/cards/card-x');
  assert.equal(res.status, 404);
  assert.equal((await json(res)).error.code, 'card_not_found');
});

test('gachas in one game locale, and none for a version without them', async () => {
  const { app } = await setup();
  const body = (await (
    await app.request('/api/v1/gachas?game=eng')
  ).json()) as { gachas: { name: unknown }[]; masterVersion: string };
  assert.equal(body.masterVersion, 'mv2');
  assert.deepEqual(
    body.gachas.map((gacha) => gacha.name),
    ['Gacha'],
  );
  const older = (await (await app.request('/api/v1/gachas?mv=mv1')).json()) as {
    gachas: unknown[];
  };
  assert.deepEqual(older.gachas, []);
});

test('members and one member with its cards and theme', async () => {
  const { app } = await setup();
  const list = await json(await app.request('/api/v1/members?game=eng'));
  assert.deepEqual(
    list.members.map((m) => m.name),
    ['One', 'Two'],
  );
  const one = await json(await app.request('/api/v1/members/chr-1'));
  assert.deepEqual(one.cardIds, ['card-a', 'card-c']);
  assert.equal(one.member.name, '一');
  assert.equal(one.theme.color1, '#fff');
  assert.equal((await app.request('/api/v1/members/chr-9')).status, 404);
});

test('the parts of a member’s page, in the locale asked for', async () => {
  const { app } = await setup();
  const read = async (path: string) => {
    const res = await app.request(`/api/v1/members/chr-1/${path}`);
    assert.equal(res.status, 200, path);
    return (await res.json()) as {
      comment: unknown;
      masterVersion: string;
      stickers: { join: { image: unknown }[] };
      voices: { text: unknown; textJa: unknown }[];
    };
  };
  const profile = await read('profile?game=eng');
  assert.equal(profile.comment, 'Hi');
  assert.equal(profile.masterVersion, 'mv2');
  const voices = await read('voices?game=eng');
  assert.deepEqual(voices.voices, [
    { id: 'cv-1', text: 'Voice', textJa: '声' },
  ]);
  const pictures = await read('pictures?game=eng');
  assert.equal(pictures.stickers.join[0]!.image, 'en.webp');
  for (const path of [
    '/members/chr-9/profile',
    '/members/chr-2/voices',
    '/members/..%2Fchr-1/pictures',
  ]) {
    const res = await app.request(`/api/v1${path}`);
    assert.equal(res.status, 404, path);
    assert.equal((await json(res)).error.code, 'member_not_found', path);
  }
  assert.equal(
    (await app.request('/api/v1/members/chr-1/secrets')).status,
    404,
  );
});

test('data built before the member pages keeps answering for the member', async () => {
  const objects = Object.fromEntries(
    Object.entries(data()).filter(([key]) => !key.includes('/members/')),
  );
  const { app } = await setup(objects);
  const one = await app.request('/api/v1/members/chr-1');
  assert.equal(one.status, 200);
  assert.deepEqual((await json(one)).cardIds, ['card-a', 'card-c']);
  for (const part of ['profile', 'pictures', 'voices']) {
    const res = await app.request(`/api/v1/members/chr-1/${part}`);
    assert.equal(res.status, 404, part);
    assert.equal((await json(res)).error.code, 'member_not_found', part);
  }
});

test('versions are paged 20 at a time', async () => {
  const { app } = await setup();
  const first = await json(await app.request('/api/v1/versions'));
  assert.equal(first.versions.length, 20);
  assert.deepEqual(
    (first.versions as { changes: unknown }[])
      .slice(0, 2)
      .map((v) => v.changes),
    [{ cards: { added: ['c'], changed: [], removed: [] }, music: null }, null],
  );
  assert.equal(first.nextCursor, '20');
  const second = await json(await app.request('/api/v1/versions?cursor=20'));
  assert.equal(second.versions.length, 5);
  assert.equal(second.nextCursor, null);
  assert.equal((await app.request('/api/v1/versions?cursor=-1')).status, 400);
});

test('reload picks up a new live version; files are read once', async () => {
  const { app, objects, s3 } = await setup();
  await app.request('/api/v1/cards');
  const gets = s3.gets;
  await app.request('/api/v1/cards');
  assert.equal(s3.gets, gets, 'cached in memory');
  objects['data/current.json'] = {
    ...(objects['data/current.json'] as object),
    masterVersion: 'mv1',
  };
  const res = await app.request('/internal/reload', { method: 'POST' });
  assert.deepEqual(await json(res), { changed: true, masterVersion: 'mv1' });
  const body = await json(await app.request('/api/v1/cards'));
  assert.equal(body.masterVersion, 'mv1');
});

test('a file that does not exist is not kept in memory', async () => {
  const { app, objects, s3 } = await setup();
  assert.equal((await app.request('/api/v1/cards/new-card')).status, 404);
  const gets = s3.gets;
  assert.equal((await app.request('/api/v1/cards/new-card')).status, 404);
  assert.equal(s3.gets, gets + 1, 'read again');
  objects['data/mv2/cards/new-card.json'] = {
    card: { name: { jpn: '新' } },
    masterVersion: 'mv2',
    schemaVersion: 1,
  };
  assert.equal((await app.request('/api/v1/cards/new-card')).status, 200);
  const found = s3.gets;
  assert.equal((await app.request('/api/v1/cards/new-card')).status, 200);
  assert.equal(s3.gets, found, 'a file that exists is read once');
});

test('unknown paths use the shared error shape', async () => {
  const { app } = await setup();
  const res = await app.request('/nope');
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), {
    error: { code: 'not_found', message: 'Not found' },
  });
});

interface OpenApi {
  components: { schemas: Record<string, unknown> };
  openapi: string;
  paths: Record<string, Record<string, unknown>>;
  servers: { url: string }[];
}

test('the OpenAPI document covers every public route and nothing else', async () => {
  const { app } = await setup();
  const res = await app.request('/api/v1/openapi.json');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=300');
  const document = (await res.json()) as OpenApi;
  assert.match(document.openapi, /^3\.1\./);
  const base = document.servers[0]!.url;
  const documented = Object.entries(document.paths).flatMap(([path, ops]) =>
    Object.keys(ops).map((method) => `${method.toUpperCase()} ${base}${path}`),
  );
  // Middleware (method ALL, such as CORS) is not an endpoint.
  const registered = app.routes
    .filter(
      (route) => route.method !== 'ALL' && !route.path.startsWith('/internal'),
    )
    .map(
      // `:name{pattern}` and `:name` both become `{name}`.
      (route) =>
        `${route.method} ${route.path.replaceAll(/:(\w+)(\{[^}]*\})?/g, '{$1}')}`,
    );
  assert.deepEqual([...new Set(registered)].sort(), documented.sort());
  assert.ok(
    app.routes.some((route) => route.path === '/internal/reload'),
    'the internal route exists but is left out',
  );
});

test('every $ref in the OpenAPI document resolves', async () => {
  const { app } = await setup();
  const document = (await (
    await app.request('/api/v1/openapi.json')
  ).json()) as OpenApi;
  const refs = JSON.stringify(document).matchAll(
    /"\$ref":"#\/components\/schemas\/([^"]+)"/g,
  );
  const names = new Set([...refs].map((match) => match[1]!));
  assert.ok(names.size > 10);
  for (const name of names)
    assert.ok(name in document.components.schemas, `missing schema ${name}`);
});

test('docs serves the reference page with a pinned, integrity-checked script', async () => {
  const { app } = await setup();
  const res = await app.request('/api/v1/docs');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /^text\/html/);
  const html = await res.text();
  assert.match(html, /@scalar\/api-reference@\d+\.\d+\.\d+\//);
  assert.match(html, /integrity="sha384-[A-Za-z0-9+/=]+"/);
  assert.match(html, /\/api\/v1\/openapi\.json/);
});

test('songs, a song and its charts', async () => {
  const { app } = await setup();
  const list = (await (await app.request('/api/v1/music?game=eng')).json()) as {
    masterVersion: string;
    music: { title: unknown }[];
  };
  assert.equal(list.masterVersion, 'mv2');
  assert.deepEqual(
    list.music.map((song) => song.title),
    ['Song'],
  );
  const song = (await (
    await app.request('/api/v1/music/m0001?game=jpn')
  ).json()) as { music: { title: unknown } };
  assert.equal(song.music.title, '曲');
  const chart = (await (
    await app.request('/api/v1/music/m0001/charts/expert')
  ).json()) as { notes: unknown; version: number };
  assert.deepEqual(chart.notes, [[0, 0, 4, 0]]);
  for (const [path, code] of [
    ['/api/v1/music/m0002', 'music_not_found'],
    ['/api/v1/music/M1', 'music_not_found'],
    ['/api/v1/music/m0001/charts/easy', 'chart_not_found'],
    ['/api/v1/music/m0001/charts/master', 'chart_not_found'],
  ] as const) {
    const res = await app.request(path);
    assert.equal(res.status, 404, path);
    assert.equal((await json(res)).error.code, code, path);
  }
});
