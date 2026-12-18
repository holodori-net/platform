import { drizzle } from 'drizzle-orm/node-sqlite';
import { DatabaseSync } from 'node:sqlite';

export function createGameDatabase(client: DatabaseSync) {
  return drizzle({ client });
}

export type GameDatabase = ReturnType<typeof createGameDatabase>;

export function withGameDatabase<T>(
  operation: (database: GameDatabase) => T,
  path: string,
): T {
  const client = new DatabaseSync(path, { readOnly: true });
  try {
    return operation(createGameDatabase(client));
  } finally {
    client.close();
  }
}
