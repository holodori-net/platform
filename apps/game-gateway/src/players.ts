import type { log as Log } from '@holodori/core';
import type { GatewayPlayer } from '@holodori/server-kit';

import { errorText, HttpError } from '@holodori/server-kit';

import type { Pool } from './pool.ts';
import type { PlayerStore } from './store.ts';

import { GameBusy } from './pool.ts';

const DAY = 86_400_000;
const HOUR = 3_600_000;

export interface PlayersDeps {
  /** Every linked player, from the account service. */
  boundPlayers: () => Promise<string[]>;
  log: typeof Log;
  now: () => Date;
  pool: Pool;
  store: PlayerStore;
}

export type Players = ReturnType<typeof createPlayers>;

/**
 * Time between two background updates: 30 s, and less once a day of those is
 * not enough to reach every linked player one and a half times.
 */
export const backgroundInterval = (linked: number): number =>
  Math.max(2_000, Math.min(30_000, DAY / (linked * 1.5 || 1)));

/** Looking players up on request, and keeping the linked ones up to date. */
export function createPlayers(deps: PlayersDeps) {
  const { log, now, pool, store } = deps;
  /** Players someone is looking at whose data is old. */
  const viewed = new Set<string>();
  let linked: string[] = [];
  let linkedAt = -Infinity;
  let timer: NodeJS.Timeout | undefined;
  let running = false;

  async function readLinked(): Promise<void> {
    if (now().getTime() - linkedAt < HOUR) return;
    try {
      linked = await deps.boundPlayers();
      linkedAt = now().getTime();
    } catch (error) {
      // The last list stays in use; asked again with the next update.
      log('warn', 'no list of linked players', { error: errorText(error) });
    }
  }

  /** Updates one player: the ones looked at first, then the longest untried. */
  async function updateOne(): Promise<void> {
    if (!pool.isAvailable()) return;
    await readLinked();
    const [first] = viewed;
    const playerId = first ?? (await store.nextDue(linked, now()));
    if (!playerId) return;
    try {
      const player = await pool.background(playerId);
      if (player === 'skipped') return;
      if (player) await store.save(player, now());
      else await store.markAttempt(playerId, now());
    } catch {
      await store.markAttempt(playerId, now());
    }
    viewed.delete(playerId);
  }

  function schedule(): void {
    timer = setTimeout(() => {
      void updateOne()
        .catch((error: unknown) =>
          log('error', 'background update failed', { error: errorText(error) }),
        )
        .finally(() => {
          if (running) schedule();
        });
    }, backgroundInterval(linked.length));
  }

  return {
    async lookup(playerId: string, userKey: string): Promise<GatewayPlayer> {
      let player;
      try {
        player = await pool.lookup(playerId, userKey);
      } catch (error) {
        if (error instanceof GameBusy)
          throw new HttpError(503, 'game_busy', 'too many lookups right now');
        await store.markAttempt(playerId, now());
        throw new HttpError(
          503,
          'game_unavailable',
          'the game cannot be reached now',
        );
      }
      if (!player) {
        await store.markAttempt(playerId, now());
        throw new HttpError(404, 'player_not_found', 'no player has this ID');
      }
      viewed.delete(playerId);
      return store.save(player, now());
    },

    refresh(playerIds: string[]): void {
      for (const playerId of playerIds) viewed.add(playerId);
    },

    startBackground(): void {
      running = true;
      schedule();
    },

    stopBackground(): void {
      running = false;
      clearTimeout(timer);
    },

    updateOne,
  };
}
