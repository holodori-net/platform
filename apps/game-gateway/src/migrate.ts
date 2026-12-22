import {
  databaseEnvSchema,
  migrateSchema,
  openDatabase,
  serviceLog,
} from '@holodori/server-kit';
import { fileURLToPath } from 'node:url';

/** Brings the schema `game` up to date; runs before a new version starts. */
const database = openDatabase(
  { log: serviceLog },
  databaseEnvSchema.parse(process.env),
);
try {
  await migrateSchema(
    { db: database.db, log: serviceLog },
    {
      folder: fileURLToPath(new URL('../migrations', import.meta.url)),
      schema: 'game',
    },
  );
} finally {
  await database.close();
}
