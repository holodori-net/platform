import { eq } from 'drizzle-orm';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { cleanUp } from '../src/cleanup.ts';
import { createKeys } from '../src/keys.ts';
import { readReturnTo } from '../src/return-to.ts';
import { identities, sessions, users } from '../src/schema.ts';
import { API, setUp, WEB } from './helpers.ts';

const HOUR = 3_600_000;
let t: Awaited<ReturnType<typeof setUp>>;
before(async () => {
  t = await setUp();
});
after(() => t.close());

const ada = { email: 'ada@example.com', name: 'Ada', sub: 'sub-ada' };

test('a first sign-in creates the account and opens linking', async () => {
  const client = t.browser();
  assert.equal(
    await t.signIn(client, ada, '/zh-TW/cht/cards'),
    `${WEB}/zh-TW/cht/account?bind=1`,
  );
  const { user } = await client.json(200, 'GET', '/v1/me');
  assert.equal(user.displayName, 'Ada');
  assert.equal(user.email, 'ada@example.com');
  assert.deepEqual(user.gameProfiles, { count: 0, limit: 5 });
  assert.equal(user.defaultProfile, null);
  assert.equal(user.unreadNotifications, 0);
  assert.equal(user.loginMethods[0].provider, 'google');
});

test('later sign-ins return to the page and follow Google', async () => {
  const client = t.browser();
  const to = await t.signIn(
    client,
    { ...ada, email: 'ada@new.example', name: 'Ada L.' },
    '/en/eng/cards?type=cute#list',
  );
  assert.equal(to, `${WEB}/en/eng/cards?type=cute&signed_in=1#list`);
  const { user } = await client.json(200, 'GET', '/v1/me');
  assert.equal(user.displayName, 'Ada L.');
  assert.equal(user.email, 'ada@new.example');
  assert.equal(await t.db.$count(users), 1);
  assert.equal(await t.signIn(t.browser(), ada), `${WEB}/ja/jpn/`);
});

test('someone without a name gets a nickname that stays', async () => {
  const client = t.browser();
  const noName = { email: 'x@example.com', sub: 'sub-x' };
  await t.signIn(client, noName);
  const first = (await client.json(200, 'GET', '/v1/me')).user.displayName;
  assert.match(first, /^玩家[2-9A-Z]{4}$/);
  await t.signIn(client, noName);
  assert.equal(
    (await client.json(200, 'GET', '/v1/me')).user.displayName,
    first,
  );
});

test('the cookies are out of reach of scripts and other sites', async () => {
  const client = t.browser();
  const start = await client.get('/auth/google/start');
  assert.match(
    start.headers.get('Set-Cookie')!,
    /^__Host-hd_oauth=[\w-]+; Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
  );
  const google = new URL(start.headers.get('Location')!);
  assert.equal(google.origin, 'https://accounts.google.com');
  assert.equal(google.searchParams.get('scope'), 'openid email profile');
  assert.equal(google.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(
    google.searchParams.get('redirect_uri'),
    `${API}/auth/google/callback`,
  );
  const code = t.google.code(google.href, ada);
  const end = await client.get(
    `/auth/google/callback?code=${code}&state=${google.searchParams.get('state')}`,
  );
  const session = end.headers
    .getSetCookie()
    .find((line) => line.startsWith('__Secure-hd_session='))!;
  assert.match(
    session,
    /^__Secure-hd_session=[\w-]{43}; Max-Age=2592000; Domain=holodori\.net; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
  );
  const token = client.jar.get('__Secure-hd_session')!;
  const rows = await t.db.select().from(sessions);
  assert.ok(rows.every((row) => !Buffer.from(row.tokenHash).includes(token)));
  assert.equal(client.jar.has('__Host-hd_oauth'), false);
});

test('signing in again replaces the old session', async () => {
  const client = t.browser();
  await t.signIn(client, ada);
  const old = client.jar.get('__Secure-hd_session')!;
  await t.signIn(client, ada);
  const other = t.browser();
  other.jar.set('__Secure-hd_session', old);
  assert.equal((await other.json(200, 'GET', '/v1/me')).user, null);
});

test('forged and stale sign-ins fail without a session', async () => {
  const attempt = async (
    change: (url: URL) => {
      claims?: Record<string, unknown>;
      code?: string;
      state?: string;
    },
    prepare: (client: ReturnType<typeof t.browser>) => void = () => undefined,
  ) => {
    const client = t.browser();
    const start = await client.get(
      '/auth/google/start?return_to=/en/eng/music',
    );
    const url = new URL(start.headers.get('Location')!);
    const { claims, code, state } = change(url);
    prepare(client);
    const end = await client.get(
      `/auth/google/callback?code=${code ?? t.google.code(url.href, ada, claims)}&state=${state ?? url.searchParams.get('state')}`,
    );
    assert.equal(client.jar.has('__Secure-hd_session'), false);
    return end.headers.get('Location');
  };
  const failed = `${WEB}/en/eng/login?error=failed&return_to=%2Fen%2Feng%2Fmusic`;
  assert.equal(await attempt(() => ({ state: 'other' })), failed);
  assert.equal(await attempt(() => ({ code: 'unknown' })), failed);
  for (const claims of [
    { nonce: 'other' },
    { aud: 'someone-else' },
    { azp: 'someone-else' },
    { iss: 'https://evil.example' },
    { exp: 1 },
    { sub: undefined },
  ])
    assert.equal(await attempt(() => ({ claims })), failed);
  // Without the cookie the language is not known either.
  const plain = `${WEB}/ja/jpn/login?error=failed`;
  assert.equal(
    await attempt(
      () => ({}),
      (c) => c.jar.clear(),
    ),
    plain,
  );
  assert.equal(
    await attempt(
      () => ({}),
      (c) => {
        const value = c.jar.get('__Host-hd_oauth')!;
        c.jar.set('__Host-hd_oauth', `${value.slice(0, -2)}AA`);
      },
    ),
    plain,
  );
});

test('a cancelled sign-in goes back to the login page', async () => {
  const client = t.browser();
  const start = await client.get('/auth/google/start?return_to=/en/eng/music');
  const state = new URL(start.headers.get('Location')!).searchParams.get(
    'state',
  );
  const end = await client.get(
    `/auth/google/callback?error=access_denied&state=${state}`,
  );
  assert.equal(
    end.headers.get('Location'),
    `${WEB}/en/eng/login?error=cancelled&return_to=%2Fen%2Feng%2Fmusic`,
  );
});

test('return_to only accepts pages of the website', () => {
  const read = (value?: string) => readReturnTo(value, WEB);
  const home = { locales: '/ja/jpn', path: null };
  for (const value of [
    undefined,
    '',
    'https://evil.example/ja/jpn',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'https://www.holodori.net@evil.example/',
    'https://www.holodori.net.evil.example/',
    'https://user@www.holodori.net/',
    'http://www.holodori.net/',
    'javascript:alert(1)',
    '\tjavascript:alert(1)',
    '/.//evil.example',
    `/${'a'.repeat(2000)}`,
  ])
    assert.deepEqual(read(value), home, String(value));
  assert.deepEqual(read('/zh-TW/cht/login?return_to=/x'), {
    locales: '/zh-TW/cht',
    path: null,
  });
  assert.deepEqual(
    read('https://www.holodori.net/en/eng/cards?a=1&signed_in=1'),
    {
      locales: '/en/eng',
      path: '/en/eng/cards?a=1',
    },
  );
});

test('sessions slide and end after 30 days without a visit', async () => {
  const client = t.browser();
  await t.signIn(client, ada);
  const cookies = async () =>
    (await client.get('/v1/me')).headers.getSetCookie().length;
  assert.equal(await cookies(), 0);
  t.later(HOUR);
  assert.equal(await cookies(), 1);
  assert.equal(await cookies(), 0);
  t.later(29 * 24 * HOUR);
  assert.equal(await cookies(), 1);
  t.later(30 * 24 * HOUR);
  assert.equal((await client.json(200, 'GET', '/v1/me')).user, null);
  assert.equal(client.jar.size, 0);
  await cleanUp(t.db, t.clock.now);
  assert.equal(await t.db.$count(sessions), 0);
});

test('signing out ends the session', async () => {
  const client = t.browser();
  await t.signIn(client, ada);
  const token = client.jar.get('__Secure-hd_session')!;
  assert.equal((await client.send('POST', '/auth/logout')).status, 204);
  assert.equal(client.jar.size, 0);
  client.jar.set('__Secure-hd_session', token);
  await client.json(401, 'GET', '/v1/me/notifications');
});

test('writes from other sites are refused, reads get no CORS', async () => {
  const client = t.browser();
  await t.signIn(client, ada);
  for (const origin of [
    'https://evil.example',
    'https://og.holodori.net',
    'null',
    '',
  ])
    for (const [method, path] of [
      ['DELETE', '/v1/me'],
      ['POST', '/auth/logout'],
      ['POST', '/v1/me/game-profiles/lookup'],
    ] as const)
      assert.equal(
        (await client.send(method, path, undefined, { Origin: origin })).status,
        403,
      );
  const own = await client.get('/v1/me');
  assert.equal(own.headers.get('Access-Control-Allow-Origin'), WEB);
  assert.equal(own.headers.get('Access-Control-Allow-Credentials'), 'true');
  assert.equal(own.headers.get('Cache-Control'), 'no-store');
  // The website reads the error codes too.
  const refused = await t.browser().get('/v1/me/export');
  assert.equal(refused.status, 401);
  assert.equal(refused.headers.get('Access-Control-Allow-Origin'), WEB);
  assert.equal(refused.headers.get('Access-Control-Allow-Credentials'), 'true');
  const other = await client.send('GET', '/v1/me', undefined, {
    Origin: 'https://evil.example',
  });
  assert.equal(other.headers.get('Access-Control-Allow-Origin'), null);
  const preflight = await client.send('OPTIONS', '/v1/me', undefined, {
    'Access-Control-Request-Method': 'DELETE',
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Max-Age'), '7200');
});

test('every /v1 endpoint except /v1/me needs a session', async () => {
  const id = '019b0000-0000-7000-8000-000000000000';
  for (const [method, path] of [
    ['DELETE', '/v1/me'],
    ['GET', '/v1/me/export'],
    ['GET', '/v1/me/notifications'],
    ['GET', '/v1/me/game-profiles'],
    ['POST', '/v1/me/game-profiles/lookup'],
    ['POST', '/v1/me/game-profiles/code'],
    ['POST', '/v1/me/game-profiles/verify'],
    ['POST', `/v1/me/game-profiles/${id}/sync`],
    ['PUT', '/v1/me/game-profiles/default'],
    ['DELETE', `/v1/me/game-profiles/${id}`],
  ] as const)
    assert.equal(
      (await t.browser().json(401, method, path)).error.code,
      'unauthorized',
      `${method} ${path}`,
    );
});

test('deleting the account removes everything of that person', async () => {
  const client = t.browser();
  await t.signIn(client, { email: 'gone@example.com', sub: 'sub-gone' });
  const second = t.browser();
  await t.signIn(second, { email: 'gone@example.com', sub: 'sub-gone' });
  assert.equal((await client.send('DELETE', '/v1/me')).status, 204);
  assert.equal(client.jar.size, 0);
  assert.equal((await second.json(200, 'GET', '/v1/me')).user, null);
  assert.equal(
    await t.db.$count(identities, eq(identities.subject, 'sub-gone')),
    0,
  );
  assert.equal(
    await t.signIn(client, { email: 'gone@example.com', sub: 'sub-gone' }),
    `${WEB}/ja/jpn/account?bind=1`,
  );
});

test('sealed values expire and user keys are short and stable', () => {
  const keys = createKeys('k'.repeat(40));
  const time = new Date('2027-01-01T00:00:00Z');
  const sealed = keys.seal({ a: 1 }, new Date(time.getTime() + 1000));
  assert.deepEqual(keys.open(sealed, time), { a: 1 });
  assert.equal(keys.open(sealed, new Date(time.getTime() + 1000)), null);
  assert.equal(createKeys('j'.repeat(40)).open(sealed, time), null);
  for (const value of ['', 'x', 'AAAA'.repeat(20)])
    assert.equal(keys.open(value, time), null);
  assert.match(keys.userKey('1'), /^[0-9a-f]{4}$/);
  assert.equal(keys.userKey('1'), keys.userKey('1'));
  assert.throws(() => createKeys('short'));
});

test('nothing personal reaches the log', () => {
  const all = t.logs.join('\n');
  assert.doesNotMatch(all, /example\.com|sub-|code-\d/);
});
