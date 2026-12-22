import type { log as Log } from '@holodori/core';

import { type Database, errorText } from '@holodori/server-kit';

import { deleteOldCodes } from './game-profiles.ts';
import { deleteOldCounters } from './limits.ts';
import { deleteOldNotifications } from './notifications.ts';
import { deleteOldSessions } from './sessions.ts';

const HOUR = 3_600_000;

/** Deletes what has ended: sessions, codes, limit counters, old notifications. */
export async function cleanUp(db: Database, now: Date): Promise<void> {
  await deleteOldSessions(db, now);
  await deleteOldCodes(db, now);
  await deleteOldCounters(db, now);
  await deleteOldNotifications(db, now);
}

/** Cleans up every hour; harmless when several replicas do. Returns how to stop. */
export function startCleanUp(deps: {
  db: Database;
  log: typeof Log;
}): () => void {
  const run = () =>
    cleanUp(deps.db, new Date()).catch((error: unknown) =>
      deps.log('error', 'cleaning up failed', { error: errorText(error) }),
    );
  void run();
  const timer = setInterval(() => void run(), HOUR);
  return () => clearInterval(timer);
}
