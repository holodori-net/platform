import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';

import { type Database, migrateSchema } from './db.ts';

/** A migrated Postgres in memory, for tests. */
export async function testDatabase(
  schema: string,
  folder: string,
): Promise<{ close: () => Promise<void>; db: Database }> {
  const client = new PGlite();
  await client.exec(`create schema ${schema}`);
  const db = drizzle({ client });
  await migrateSchema({ db, log: () => undefined }, { folder, schema });
  return { close: () => client.close(), db };
}
