import type { log as Log } from '@holodori/core';

import { errorText, type OpenDatabase } from '@holodori/server-kit';

const RETRY_MS = 1_000;

type Connection = ReturnType<OpenDatabase['dedicated']>;

/**
 * Holds a Postgres advisory lock on a connection of its own, so that of two
 * pods during a rollout only one is signed in to the game. Calls `onGain` once
 * it has the lock and `onLoss` when the connection, and so the lock, is gone.
 */
export function startLeadership(options: {
  connect: () => Connection;
  log: typeof Log;
  onGain: () => void;
  onLoss: () => Promise<void>;
}): { stop: () => Promise<void> } {
  const { log } = options;
  let client: Connection | undefined;
  let leading = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  function later(): void {
    if (!stopped) timer = setTimeout(() => void attempt(), RETRY_MS);
  }

  function lost(from: Connection): void {
    if (client !== from) return;
    client = undefined;
    // Without the lock an attempt is running or due, which opens a new one.
    if (!leading) return;
    leading = false;
    log('warn', 'lost the lock for the game accounts');
    void options.onLoss().finally(later);
  }

  async function attempt(): Promise<void> {
    try {
      if (!client) {
        const opened = options.connect();
        opened.on('error', () => lost(opened));
        opened.on('end', () => lost(opened));
        client = opened;
        await opened.connect();
      }
      const { rows } = await client.query<{ held: boolean }>(
        `select pg_try_advisory_lock(hashtext('game-gateway')) as held`,
      );
      if (stopped) return;
      if (!rows[0]?.held) return later();
      leading = true;
      log('info', 'holds the lock for the game accounts');
      options.onGain();
    } catch (error) {
      log('warn', 'cannot ask for the lock', { error: errorText(error) });
      const failed = client;
      client = undefined;
      await failed?.end().catch(() => undefined);
      later();
    }
  }
  void attempt();

  return {
    /** Lets the next pod take over; call it after the accounts are closed. */
    async stop() {
      stopped = true;
      clearTimeout(timer);
      const held = client;
      client = undefined;
      await held?.end().catch(() => undefined);
    },
  };
}
