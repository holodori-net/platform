import {
  databaseEnvSchema,
  migrateSchema,
  openDatabase,
  serviceLog,
} from '@holodori/server-kit';
import { fileURLToPath } from 'node:url';

/** Brings the schema `account` up to date; runs before a new version starts. */
const database = openDatabase(
  { log: serviceLog },
  databaseEnvSchema.parse(process.env),
);
try {
  await migrateSchema(
    { db: database.db, log: serviceLog },
    {
      folder: fileURLToPath(new URL('../migrations', import.meta.url)),
      schema: 'account',
    },
  );
} finally {
  await database.close();
}
