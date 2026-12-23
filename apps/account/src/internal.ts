import {
  type ApiEnv,
  type BoundPlayersResponse,
  createServiceApp,
  type Database,
  type ServiceAppOptions,
} from '@holodori/server-kit';
import { type Hono } from 'hono';

import { gameLinks } from './schema.ts';

/**
 * What only the game-gateway may read. It is served on a port of its own, so
 * that a network policy can let the game-gateway in there and nobody else;
 * the public app has none of it.
 */
export function createInternalApp(
  deps: ServiceAppOptions & { db: Database },
): Hono<ApiEnv> {
  const app = createServiceApp(deps);
  /** Every linked player, for the background updates; names nobody. */
  app.get('/internal/v1/bound-players', async (c) => {
    const rows = await deps.db
      .select({ playerId: gameLinks.playerId })
      .from(gameLinks);
    return c.json({
      playerIds: rows.map(({ playerId }) => playerId),
    } satisfies BoundPlayersResponse);
  });
  return app;
}
