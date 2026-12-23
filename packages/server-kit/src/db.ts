import type { log } from '@holodori/core';
import type { PgAsyncDatabase } from 'drizzle-orm/pg-core';

import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { z } from 'zod';

/** A Drizzle database over any Postgres driver: `pg` in a service, PGlite in tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Database = PgAsyncDatabase<any>;

/** Where a service's database is and the role it signs in with. */
export const databaseEnvSchema = z.object({
  DB_HOST: z.string().min(1),
  DB_NAME: z.string().min(1).default('holodori'),
  DB_PASSWORD: z.string().min(1),
  DB_PORT: z.coerce.number().int().default(5432),
  DB_USER: z.string().min(1),
});

export interface OpenDatabase {
  close: () => Promise<void>;
  db: Database;
  /** A connection of its own, outside the pool; for session-level locks. */
  dedicated: () => pg.Client;
  ping: () => Promise<boolean>;
}

/**
 * Opens a small pool (5 connections). Tables are always named with their
 * schema, so no `search_path` is set.
 */
export function openDatabase(
  deps: { log: typeof log },
  env: z.infer<typeof databaseEnvSchema>,
): OpenDatabase {
  const connection = {
    application_name: env.DB_USER,
    connectionTimeoutMillis: 5_000,
    database: env.DB_NAME,
    host: env.DB_HOST,
    password: env.DB_PASSWORD,
    port: env.DB_PORT,
    user: env.DB_USER,
  };
  const pool = new pg.Pool({
    ...connection,
    max: 5,
    statement_timeout: 15_000,
  });
  // Without a listener, an idle connection the server closes ends the process.
  pool.on('error', (error) =>
    deps.log('warn', 'database connection lost', { error: error.message }),
  );
  return {
    close: () => pool.end(),
    db: drizzle({ client: pool }),
    dedicated: () => new pg.Client({ ...connection, keepAlive: true }),
    ping: async () => {
      await pool.query('select 1');
      return true;
    },
  };
}

export interface MigrateDeps {
  db: Database;
  log: typeof log;
}

/**
 * The line that marks a migration after which older versions of the service no
 * longer work, such as one that removes a column.
 */
export const BREAKS_OLDER_VERSIONS = /^-- breaks older versions\b/m;

/**
 * Applies the migrations of `folder` (made by `drizzle-kit generate`) that
 * the schema does not record yet, all in one transaction. Drizzle's own
 * migrator starts with `CREATE SCHEMA`, which a role that owns only its
 * schema may not run, so the applied ones are recorded here instead.
 *
 * Fails when the schema records a migration that this version does not have
 * and that breaks older versions: this is a rollback too far. The failed Job
 * stops the deployment, and the running version stays.
 */
export async function migrateSchema(
  deps: MigrateDeps,
  options: { folder: string; schema: string },
): Promise<string[]> {
  const migrations = readMigrationFiles({ migrationsFolder: options.folder });
  const table = sql`${sql.identifier(options.schema)}.${sql.identifier('migrations')}`;
  return deps.db.transaction(async (tx) => {
    // One migration run at a time; released with the transaction.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`migrate:${options.schema}`}))`,
    );
    await tx.execute(
      sql`create table if not exists ${table} (name text primary key, applied_at timestamptz not null default now())`,
    );
    await tx.execute(
      sql`alter table ${table} add column if not exists breaks_older boolean not null default false`,
    );
    const { rows } = (await tx.execute(
      sql`select name, breaks_older from ${table} order by name`,
    )) as { rows: { breaks_older: boolean; name: string }[] };
    const known = new Set(migrations.map(({ name }) => name));
    const tooNew = rows.filter(
      (row) => row.breaks_older && !known.has(row.name),
    );
    if (tooNew.length > 0)
      throw new Error(
        `schema ${options.schema} is too new for this version: ${tooNew.map(({ name }) => name).join(', ')}`,
      );
    const done = new Set(rows.map((row) => row.name));
    const applied: string[] = [];
    for (const migration of migrations) {
      if (done.has(migration.name)) continue;
      for (const statement of migration.sql)
        await tx.execute(sql.raw(statement));
      await tx.execute(
        sql`insert into ${table} (name, breaks_older) values (${migration.name}, ${migration.sql.some((text) => BREAKS_OLDER_VERSIONS.test(text))})`,
      );
      applied.push(migration.name);
    }
    deps.log('info', 'database schema is current', {
      applied,
      schema: options.schema,
    });
    return applied;
  });
}
