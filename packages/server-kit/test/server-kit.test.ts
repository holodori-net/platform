import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import assert from 'node:assert/strict';
import {
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  BREAKS_OLDER_VERSIONS,
  createServiceApp,
  errorText,
  HttpError,
  internalAuth,
  migrateSchema,
  playerIdSchema,
  redact,
} from '../src/index.ts';

const TOKEN = 'a-token-of-at-least-32-characters-0';

test('errors, health and caching look the same in every service', async () => {
  const logs: string[] = [];
  let ready = false;
  const app = createServiceApp({
    log: (_level, msg, fields) => logs.push(JSON.stringify({ msg, ...fields })),
    ready: async () => {
      if (!ready) throw new Error('no database');
      return true;
    },
  });
  app.get('/refused', () => {
    throw new HttpError(429, 'slow_down', 'later', { retryAt: 'then' });
  });
  app.get('/v1/things/:id/broken', () => {
    throw new Error('secret detail');
  });
  const get = async (path: string) => {
    const response = await app.request(path);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    return { body: await response.json(), status: response.status };
  };
  assert.deepEqual(await get('/healthz'), { body: { ok: true }, status: 200 });
  assert.equal((await get('/readyz')).status, 503);
  ready = true;
  assert.equal((await get('/readyz')).status, 200);
  assert.deepEqual(await get('/refused'), {
    body: { error: { code: 'slow_down', message: 'later', retryAt: 'then' } },
    status: 429,
  });
  assert.equal((await get('/nowhere')).status, 404);
  const broken = await get('/v1/things/private-id/broken');
  assert.equal(broken.status, 500);
  assert.doesNotMatch(JSON.stringify(broken.body), /secret detail/);
  assert.match(logs.join(), /secret detail/);
  assert.doesNotMatch(logs.join(), /private-id/);
});

test('internal endpoints need the exact token', async () => {
  const app = createServiceApp({
    log: () => undefined,
    ready: async () => true,
  });
  app.use('/internal/*', internalAuth(TOKEN));
  app.get('/internal/x', (c) => c.json({}));
  const status = async (header?: string) =>
    (
      await app.request(
        '/internal/x',
        header ? { headers: { Authorization: header } } : {},
      )
    ).status;
  assert.equal(await status(`Bearer ${TOKEN}`), 200);
  for (const header of [undefined, TOKEN, 'Bearer', `Bearer ${TOKEN}x`])
    assert.equal(await status(header), 401);
  assert.throws(() => internalAuth('short'));
});

test('personal and secret fields are masked at any depth', () => {
  assert.deepEqual(
    redact({
      a: [{ Cookie: 'x', email: 'e', n: 1 }],
      nested: { accessToken: 't', playerId: 'P', player_id: 'P' },
      status: 200,
    }),
    {
      a: [{ Cookie: '[redacted]', email: '[redacted]', n: 1 }],
      nested: {
        accessToken: '[redacted]',
        player_id: '[redacted]',
        playerId: '[redacted]',
      },
      status: 200,
    },
  );
});

test('a failed query is logged without its values', async () => {
  const client = new PGlite();
  const error = await drizzle({ client })
    .execute(sql`select * from nowhere where email = ${'ada@example.com'}`)
    .then(
      () => null,
      (failure: unknown) => failure,
    );
  await client.close();
  assert.match(String(error), /ada@example/);
  assert.equal(errorText(error), 'database: relation "nowhere" does not exist');
  assert.equal(errorText(new TypeError('x')), 'TypeError: x');
  assert.equal(errorText('x'), 'x');
});

test('player IDs are 8 characters, typed in either case', () => {
  assert.equal(playerIdSchema.parse(' abcd1234'), 'ABCD1234');
  for (const value of ['ABCD123', 'ABCD12345', 'ABCD_123', 'ｱBCD1234', ''])
    assert.equal(playerIdSchema.safeParse(value).success, false);
});

test('migrations run once, in order, and all or nothing', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'migrations-'));
  const add = (name: string, sql: string) => {
    mkdirSync(join(folder, name));
    writeFileSync(join(folder, name, 'migration.sql'), sql);
  };
  const client = new PGlite();
  await client.exec('create schema kit');
  const run = () =>
    migrateSchema(
      { db: drizzle({ client }), log: () => undefined },
      { folder, schema: 'kit' },
    );
  try {
    add('20270101000000_one', 'create table kit.a (id int)');
    assert.deepEqual(await run(), ['20270101000000_one']);
    assert.deepEqual(await run(), []);
    add(
      '20270102000000_two',
      'alter table kit.a add b int;\n--> statement-breakpoint\nalter table kit.a add c int',
    );
    add('20270103000000_three', 'create table kit.a (id int)');
    await assert.rejects(run());
    const columns = await client.query(
      `select 1 from information_schema.columns where table_schema = 'kit' and table_name = 'a'`,
    );
    assert.equal(columns.rows.length, 1);
    rmSync(join(folder, '20270103000000_three'), { recursive: true });
    assert.deepEqual(await run(), ['20270102000000_two']);
  } finally {
    await client.close();
    rmSync(folder, { recursive: true });
  }
});

test('a version older than a breaking migration is refused', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'migrations-'));
  const add = (name: string, sql: string) => {
    mkdirSync(join(folder, name));
    writeFileSync(join(folder, name, 'migration.sql'), sql);
  };
  const client = new PGlite();
  // As the versions before `breaks_older` left it.
  await client.exec(`create schema kit;
    create table kit.migrations (name text primary key, applied_at timestamptz not null default now());
    create table kit.a (id int, b int);
    insert into kit.migrations (name) values ('20270101000000_one')`);
  const run = () =>
    migrateSchema(
      { db: drizzle({ client }), log: () => undefined },
      { folder, schema: 'kit' },
    );
  try {
    add('20270101000000_one', 'create table kit.a (id int, b int)');
    add('20270102000000_two', 'alter table kit.a add c int');
    assert.deepEqual(await run(), ['20270102000000_two']);
    rmSync(join(folder, '20270102000000_two'), { recursive: true });
    assert.deepEqual(await run(), [], 'an addition does not stop a rollback');
    add('20270102000000_two', 'alter table kit.a add c int');
    add(
      '20270103000000_three',
      '-- breaks older versions: b is gone\nalter table kit.a drop column b',
    );
    assert.deepEqual(await run(), ['20270103000000_three']);
    assert.deepEqual(await run(), []);
    rmSync(join(folder, '20270103000000_three'), { recursive: true });
    await assert.rejects(run(), /too new for this version: 20270103000000_thr/);
  } finally {
    await client.close();
    rmSync(folder, { recursive: true });
  }
});

test('migrations that remove or tighten something say that they break older versions', () => {
  const apps = fileURLToPath(new URL('../../../apps', import.meta.url));
  const files = globSync('*/migrations/*/migration.sql', { cwd: apps });
  assert.ok(files.length > 0);
  for (const file of files) {
    const text = readFileSync(join(apps, file), 'utf8');
    if (
      /\bdrop\s+(?:column|schema|table)\b|\brename\b|\bset\s+(?:data\s+type|not\s+null)\b/i.test(
        text,
      )
    )
      assert.match(text, BREAKS_OLDER_VERSIONS, file);
  }
});
