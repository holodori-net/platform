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
 * Applies the migrations of `folder` (made by `drizzle-kit generate`) that
 * the schema does not record yet, all in one transaction. Drizzle's own
 * migrator starts with `CREATE SCHEMA`, which a role that owns only its
 * schema may not run, so the applied ones are recorded here instead.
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
    const { rows } = (await tx.execute(sql`select name from ${table}`)) as {
      rows: { name: string }[];
    };
    const done = new Set(rows.map((row) => row.name));
    const applied: string[] = [];
    for (const migration of migrations) {
      if (done.has(migration.name)) continue;
      for (const statement of migration.sql)
        await tx.execute(sql.raw(statement));
      await tx.execute(
        sql`insert into ${table} (name) values (${migration.name})`,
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
