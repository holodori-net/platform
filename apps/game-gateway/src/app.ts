import type { log as Log } from '@holodori/core';

import {
  type ApiEnv,
  createServiceApp,
  HttpError,
  internalAuth,
  playerIdSchema,
  type PlayerLookupResponse,
  type PlayersBatchResponse,
} from '@holodori/server-kit';
import { type Context, type Hono } from 'hono';
import { z } from 'zod';

import type { Players } from './players.ts';
import type { PlayerStore } from './store.ts';

export interface GatewayDeps {
  internalToken: string;
  isAvailable: () => boolean;
  log: typeof Log;
  players: Players;
  ready: () => Promise<boolean>;
  store: PlayerStore;
}

const idsSchema = z.array(playerIdSchema).max(100);
const lookupSchema = z.object({
  playerId: playerIdSchema,
  userKey: z.string().min(1).max(64),
});
const batchSchema = z.object({
  full: z.boolean().default(false),
  playerIds: idsSchema,
});
const refreshSchema = z.object({ playerIds: idsSchema });

async function read<S extends z.ZodType>(
  c: Context,
  schema: S,
): Promise<z.infer<S>> {
  const body = schema.safeParse(await c.req.json().catch(() => undefined));
  if (!body.success)
    throw new HttpError(400, 'invalid_body', 'the body is not as expected');
  return body.data;
}

/** The service's endpoints; all of them are for the other services only. */
export function createApp(deps: GatewayDeps): Hono<ApiEnv> {
  const { players, store } = deps;
  const app = createServiceApp({ log: deps.log, ready: deps.ready });
  app.use('/internal/*', internalAuth(deps.internalToken));
  app.post('/internal/v1/players/lookup', async (c) => {
    const { playerId, userKey } = await read(c, lookupSchema);
    return c.json({
      player: await players.lookup(playerId, userKey),
    } satisfies PlayerLookupResponse);
  });
  app.post('/internal/v1/players/batch', async (c) => {
    const { full, playerIds } = await read(c, batchSchema);
    return c.json({
      gameAvailable: deps.isAvailable(),
      players: full
        ? await store.getFull(playerIds)
        : await store.get(playerIds),
    } satisfies PlayersBatchResponse);
  });
  app.post('/internal/v1/players/refresh', async (c) => {
    players.refresh((await read(c, refreshSchema)).playerIds);
    return c.body(null, 202);
  });
  return app;
}
