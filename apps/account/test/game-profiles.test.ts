import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { cleanUp } from '../src/cleanup.ts';
import { gameLinks, notifications, rateCounters } from '../src/schema.ts';
import { setUp, TOKEN } from './helpers.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const BASE = '/v1/me/game-profiles';
type Client = ReturnType<Awaited<ReturnType<typeof setUp>>['browser']>;
let t: Awaited<ReturnType<typeof setUp>>;

beforeEach(async () => {
  t = await setUp();
});
afterEach(() => t.close());

async function person(name: string): Promise<Client> {
  const client = t.browser();
  await t.signIn(client, { email: `${name}@example.com`, name, sub: name });
  return client;
}

const player = (playerId: string, status = 'hello') =>
  t.gateway.game.set(playerId, { level: 50, name: `P-${playerId}`, status });

async function link(client: Client, playerId: string) {
  if (!t.gateway.game.has(playerId)) player(playerId);
  await client.json(200, 'POST', `${BASE}/lookup`, { playerId });
  const { code } = await client.json(200, 'POST', `${BASE}/code`, { playerId });
  player(playerId, `よろしく ${code}!`);
  return (await client.json(200, 'POST', `${BASE}/verify`, { playerId }))
    .profile;
}

test('linking: look up, get a code, put it in the status, verify', async () => {
  const client = await person('ada');
  player('ABCD1234');
  const found = await client.json(200, 'POST', `${BASE}/lookup`, {
    playerId: ' abcd1234 ',
  });
  assert.deepEqual(found, {
    boundTo: null,
    player: {
      level: 50,
      name: 'P-ABCD1234',
      oshiId: 'chr-00001',
      playerId: 'ABCD1234',
      status: 'hello',
    },
  });
  const body = { playerId: 'ABCD1234' };
  const waiting = await client.json(200, 'POST', `${BASE}/code`, body);
  assert.match(waiting.code, /^HDN[2-9A-Z]{8}$/);
  assert.equal(waiting.expiresAt, '2027-01-10T04:30:00.000Z');

  // A reloaded page finds the code again.
  const list = await client.json(200, 'GET', BASE);
  assert.deepEqual(list.pending, [waiting]);
  assert.deepEqual(list.profiles, []);

  const wrong = await client.json(422, 'POST', `${BASE}/verify`, body);
  assert.equal(wrong.error.code, 'code_not_in_status');
  assert.equal(wrong.error.status, 'hello');

  // Full-width and lower case letters count as well.
  const wide = [...waiting.code.toLowerCase()]
    .map((c: string) => String.fromCodePoint(c.codePointAt(0)! + 0xfee0))
    .join('');
  player('ABCD1234', `あ${wide}い`);
  const { profile } = await client.json(200, 'POST', `${BASE}/verify`, body);
  assert.equal(profile.isDefault, true);
  assert.equal(profile.playerId, 'ABCD1234');
  assert.equal(profile.syncAvailableAt, null);
  assert.equal(profile.syncFailed, false);
  assert.equal(profile.refreshing, false);

  const after = await client.json(200, 'GET', BASE);
  assert.deepEqual(after, {
    gameAvailable: true,
    limit: 5,
    pending: [],
    profiles: [profile],
  });
  const { user } = await client.json(200, 'GET', '/v1/me');
  assert.deepEqual(user.defaultProfile, {
    level: 50,
    linkId: profile.linkId,
    name: 'P-ABCD1234',
    oshiId: 'chr-00001',
  });
  assert.equal(
    (await client.json(200, 'POST', `${BASE}/lookup`, body)).boundTo,
    'self',
  );
});

test('a code belongs to one person, one player and 30 minutes', async () => {
  const ada = await person('ada');
  const eve = await person('eve');
  player('AAAA0001');
  player('AAAA0002');
  const one = { playerId: 'AAAA0001' };
  await ada.json(200, 'POST', `${BASE}/lookup`, one);
  const { code } = await ada.json(200, 'POST', `${BASE}/code`, one);
  player('AAAA0001', code);
  player('AAAA0002', code);
  assert.equal(
    (await eve.json(410, 'POST', `${BASE}/verify`, one)).error.code,
    'code_expired',
  );
  await ada.json(410, 'POST', `${BASE}/verify`, { playerId: 'AAAA0002' });
  // A new code replaces the last one.
  await ada.json(200, 'POST', `${BASE}/code`, one);
  await ada.json(422, 'POST', `${BASE}/verify`, one);
  t.later(30 * MINUTE);
  await ada.json(410, 'POST', `${BASE}/verify`, one);
  assert.deepEqual((await ada.json(200, 'GET', BASE)).pending, []);
});

test('bad and unknown player IDs', async () => {
  const client = await person('ada');
  for (const playerId of [
    '',
    'ABC',
    'ABCD12345',
    'ABCD-123',
    'ＡＢＣＤ1234',
    7,
    null,
  ])
    assert.equal(
      (await client.json(400, 'POST', `${BASE}/lookup`, { playerId })).error
        .code,
      'invalid_player_id',
    );
  const unknown = { playerId: 'ZZZZ9999' };
  assert.equal(
    (await client.json(404, 'POST', `${BASE}/lookup`, unknown)).error.code,
    'player_not_found',
  );
  await client.json(404, 'POST', `${BASE}/code`, unknown);
  assert.equal((await client.send('POST', `${BASE}/lookup`)).status, 415);
  assert.equal(
    (
      await client.send('POST', `${BASE}/lookup`, {
        playerId: 'x'.repeat(5000),
      })
    ).status,
    413,
  );
});

test('a player moves to whoever verifies last, and the old owner is told', async () => {
  const ada = await person('ada');
  const eve = await person('eve');
  const first = await link(ada, 'AAAA0001');
  t.later(1000);
  const second = await link(ada, 'AAAA0002');
  assert.equal(second.isDefault, false);

  assert.equal(
    (await eve.json(200, 'POST', `${BASE}/lookup`, { playerId: 'AAAA0001' }))
      .boundTo,
    'other',
  );
  const moved = await link(eve, 'AAAA0001');
  assert.notEqual(moved.linkId, first.linkId);

  const mine = await ada.json(200, 'GET', BASE);
  assert.deepEqual(
    mine.profiles.map((p: { isDefault: boolean; playerId: string }) => [
      p.playerId,
      p.isDefault,
    ]),
    [['AAAA0002', true]],
  );
  assert.equal(
    (await ada.json(200, 'GET', '/v1/me')).user.unreadNotifications,
    1,
  );
  const page = await ada.json(200, 'GET', '/v1/me/notifications');
  assert.equal(page.nextCursor, null);
  assert.equal(page.notifications.length, 1);
  assert.deepEqual(page.notifications[0].data, {
    name: 'P-AAAA0001',
    playerId: 'AAAA0001',
  });
  assert.equal(page.notifications[0].type, 'game_profile_moved');
  assert.equal(page.notifications[0].read, false);
  assert.equal(page.notifications[0].rebound, false);
  assert.equal(
    (await ada.json(200, 'GET', '/v1/me')).user.unreadNotifications,
    0,
  );

  await link(ada, 'AAAA0001');
  const again = await ada.json(200, 'GET', '/v1/me/notifications');
  assert.equal(again.notifications[0].read, true);
  assert.equal(again.notifications[0].rebound, true);
  assert.equal(
    (await eve.json(200, 'GET', '/v1/me/notifications')).notifications.length,
    1,
  );
});

test('nobody can touch the links of someone else', async () => {
  const ada = await person('ada');
  const eve = await person('eve');
  const { linkId } = await link(ada, 'AAAA0001');
  for (const id of [linkId, 'nonsense']) {
    await eve.json(404, 'POST', `${BASE}/${id}/sync`);
    await eve.json(404, 'DELETE', `${BASE}/${id}`);
    const answer = await eve.json(404, 'PUT', `${BASE}/default`, {
      linkId: id,
    });
    assert.equal(answer.error.code, 'link_not_found');
  }
  assert.equal(await t.db.$count(gameLinks), 1);
});

test('five links at most; default and unlinking', async () => {
  const client = await person('ada');
  const ids: string[] = [];
  for (let n = 1; n <= 5; n += 1) {
    ids.push((await link(client, `AAAA000${n}`)).linkId);
    t.later(1000);
  }
  player('AAAA0006');
  await client.json(200, 'POST', `${BASE}/lookup`, { playerId: 'AAAA0006' });
  assert.equal(
    (await client.json(409, 'POST', `${BASE}/code`, { playerId: 'AAAA0006' }))
      .error.code,
    'link_limit',
  );
  assert.deepEqual(
    await client.json(200, 'PUT', `${BASE}/default`, { linkId: ids[2] }),
    { defaultLinkId: ids[2] },
  );
  const { profiles } = await client.json(200, 'GET', BASE);
  assert.deepEqual(
    profiles.map((p: { linkId: string }) => p.linkId),
    [ids[2], ids[0], ids[1], ids[3], ids[4]],
  );
  assert.deepEqual(await client.json(200, 'DELETE', `${BASE}/${ids[2]}`), {
    defaultLinkId: ids[0],
  });
  assert.deepEqual(await client.json(200, 'DELETE', `${BASE}/${ids[1]}`), {
    defaultLinkId: ids[0],
  });
});

test('only the 20 newest codes are listed', async () => {
  const client = await person('ada');
  const ids = Array.from({ length: 21 }, (_, n) => `AAAA${1000 + n}`);
  const time = '2027-01-10T04:00:00.000Z';
  for (const playerId of ids) {
    t.gateway.stored.set(playerId, {
      lastAttemptAt: time,
      level: 1,
      name: playerId,
      oshiId: 'chr-00001',
      playerId,
      status: '',
      syncedAt: time,
    });
    await client.json(200, 'POST', `${BASE}/code`, { playerId });
    t.later(1000);
  }
  const { pending } = await client.json(200, 'GET', BASE);
  assert.deepEqual(
    pending.map((item: { playerId: string }) => item.playerId),
    ids.slice(1),
  );
});

test('the fifth link cannot be exceeded by codes made earlier', async () => {
  const client = await person('ada');
  const codes: string[] = [];
  for (let n = 1; n <= 6; n += 1) {
    const playerId = `AAAA000${n}`;
    player(playerId);
    await client.json(200, 'POST', `${BASE}/lookup`, { playerId });
    const { code } = await client.json(200, 'POST', `${BASE}/code`, {
      playerId,
    });
    player(playerId, code);
    codes.push(playerId);
  }
  const answers = await Promise.all(
    codes.map((playerId) =>
      client.send('POST', `${BASE}/verify`, { playerId }),
    ),
  );
  assert.deepEqual(
    answers.map(({ status }) => status).sort(),
    [200, 200, 200, 200, 200, 409],
  );
});

test('lookups are limited per person, and deleting the account does not help', async () => {
  const client = await person('ada');
  player('AAAA0001');
  const body = { playerId: 'AAAA0001' };
  const answers = await Promise.all(
    Array.from({ length: 12 }, () =>
      client.send('POST', `${BASE}/lookup`, body),
    ),
  );
  assert.equal(answers.filter(({ status }) => status === 200).length, 10);
  const { error } = await client.json(429, 'POST', `${BASE}/lookup`, body);
  assert.equal(error.code, 'too_many_attempts');
  assert.equal(error.retryAt, '2027-01-10T04:10:00.000Z');
  await client.send('DELETE', '/v1/me');
  await t.signIn(client, { email: 'ada@example.com', name: 'ada', sub: 'ada' });
  await client.json(429, 'POST', `${BASE}/lookup`, body);
  await (await person('eve')).json(200, 'POST', `${BASE}/lookup`, body);
  t.later(10 * MINUTE);
  await client.json(200, 'POST', `${BASE}/lookup`, body);
});

test('the daily limit ends at midnight in Taipei', async () => {
  const client = await person('ada');
  player('AAAA0001');
  const body = { playerId: 'AAAA0001' };
  for (let n = 0; n < 50; n += 1) {
    if (n % 10 === 0) t.later(10 * MINUTE);
    await client.json(200, 'POST', `${BASE}/lookup`, body);
  }
  t.later(10 * MINUTE);
  const { error } = await client.json(429, 'POST', `${BASE}/lookup`, body);
  assert.equal(error.retryAt, '2027-01-10T16:00:00.000Z');
  t.clock.now = new Date(error.retryAt);
  await client.json(200, 'POST', `${BASE}/lookup`, body);
});

test('syncing: limit per game account, failures of the game are free', async () => {
  const client = await person('ada');
  const { linkId } = await link(client, 'AAAA0001');
  const sync = `${BASE}/${linkId}/sync`;
  for (const failure of ['game_busy', 'game_unavailable'] as const) {
    t.gateway.state.failure = failure;
    for (let n = 0; n < 4; n += 1)
      assert.equal((await client.json(503, 'POST', sync)).error.code, failure);
  }
  assert.equal((await client.json(200, 'GET', BASE)).gameAvailable, false);
  t.gateway.state.failure = null;
  t.later(MINUTE);
  player('AAAA0001', 'new');
  const { profile } = await client.json(200, 'POST', sync);
  assert.equal(profile.syncedAt, t.clock.now.toISOString());
  assert.equal(profile.syncAvailableAt, null);
  await client.json(200, 'POST', sync);
  const last = await client.json(200, 'POST', sync);
  assert.equal(last.profile.syncAvailableAt, '2027-01-10T04:30:00.000Z');
  const { error } = await client.json(429, 'POST', sync);
  assert.equal(error.code, 'sync_limit');
  assert.equal(error.retryAt, last.profile.syncAvailableAt);
  assert.equal(
    (await client.json(200, 'GET', BASE)).profiles[0].syncAvailableAt,
    error.retryAt,
  );
});

test('old data is updated in the background, a failed try waits six hours', async () => {
  const client = await person('ada');
  await link(client, 'AAAA0001');
  const card = async () => (await client.json(200, 'GET', BASE)).profiles[0];
  t.later(6 * HOUR);
  assert.equal((await card()).refreshing, false);
  t.later(1000);
  assert.equal((await card()).refreshing, true);
  assert.deepEqual(t.gateway.refreshed, [['AAAA0001']]);
  const stored = t.gateway.stored.get('AAAA0001')!;
  stored.lastAttemptAt = t.clock.now.toISOString();
  const failed = await card();
  assert.equal(failed.refreshing, false);
  assert.equal(failed.syncFailed, true);
});

test('the download holds everything, for its owner only', async () => {
  const client = await person('ada');
  const { linkId } = await link(client, 'AAAA0001');
  const response = await client.get('/v1/me/export');
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get('Content-Disposition')!,
    /^attachment; filename="holodori-net-user-[0-9a-f-]{36}\.json"$/,
  );
  const data = (await response.json()) as {
    account: { email: string; sessions: unknown[] };
    gameProfiles: { gameData: unknown; linkId: string; playerId: string }[];
  };
  assert.equal(data.account.email, 'ada@example.com');
  assert.equal(data.account.sessions.length, 1);
  assert.equal(data.gameProfiles[0]!.linkId, linkId);
  assert.equal(data.gameProfiles[0]!.playerId, 'AAAA0001');
  assert.deepEqual(data.gameProfiles[0]!.gameData, { rating: 1 });
});

test('notifications page by 20 and are kept for 90 days', async () => {
  const client = await person('ada');
  const { user } = await client.json(200, 'GET', '/v1/me');
  for (let n = 0; n < 25; n += 1)
    await t.db.insert(notifications).values({
      createdAt: t.clock.now,
      data: { name: String(n), playerId: 'AAAA0001' },
      kind: 'profile_moved',
      userId: user.id,
    });
  const first = await client.json(200, 'GET', '/v1/me/notifications');
  assert.equal(first.notifications.length, 20);
  assert.equal(first.notifications[0].data.name, '24');
  const rest = await client.json(
    200,
    'GET',
    `/v1/me/notifications?cursor=${first.nextCursor}`,
  );
  assert.equal(rest.notifications.length, 5);
  assert.equal(rest.nextCursor, null);
  assert.equal(rest.notifications[0].read, false);
  await client.json(400, 'GET', '/v1/me/notifications?cursor=x');
  await cleanUp(t.db, new Date(t.clock.now.getTime() + 91 * 24 * HOUR));
  assert.equal(await t.db.$count(notifications), 0);
  assert.equal(await t.db.$count(rateCounters), 0);
});

test('the internal list needs the token and names nobody', async () => {
  const client = await person('ada');
  await link(client, 'AAAA0001');
  const path = '/internal/v1/bound-players';
  assert.equal((await client.get(path)).status, 401);
  assert.equal(
    (await client.send('GET', path, undefined, { Authorization: 'Bearer x' }))
      .status,
    401,
  );
  const answer = await client.send('GET', path, undefined, {
    Authorization: `Bearer ${TOKEN}`,
  });
  assert.deepEqual(await answer.json(), { playerIds: ['AAAA0001'] });
});
