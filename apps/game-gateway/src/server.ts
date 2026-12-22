import {
  Http2Transport,
  HttpConnectHttp2Transport,
} from '@holodori-net/apis/transports';
import {
  createS3Client,
  s3EnvSchema,
  s3OptionsFromEnv,
  withS3Retry,
} from '@holodori/core';
import {
  type BoundPlayersResponse,
  databaseEnvSchema,
  openDatabase,
  runService,
  serviceLog,
} from '@holodori/server-kit';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

import { createApp } from './app.ts';
import { type BotOptions, createBot } from './bot.ts';
import { createContractSource } from './contract.ts';
import { startLeadership } from './leader.ts';
import { createPlayers } from './players.ts';
import { createPool } from './pool.ts';
import { createPlayerStore } from './store.ts';

const HOUR = 3_600_000;
const log = serviceLog;
const now = () => new Date();

const env = databaseEnvSchema
  .extend(s3EnvSchema.shape)
  .extend({
    ACCOUNT_URL: z.url(),
    /** The game accounts that look players up; the second one is optional. */
    GAME_BOT_1_CREDENTIAL: z.string().min(1),
    GAME_BOT_1_URL: z.url(),
    GAME_BOT_2_CREDENTIAL: z.string().min(1).optional(),
    GAME_BOT_2_URL: z.url().optional(),
    GIT_SHA: z.string().default('dev'),
    /** CONNECT proxy of the only address the game answers. */
    HOLODORI_PROXY_URL: z.url().optional(),
    INTERNAL_TOKEN: z.string().min(32),
    PORT: z.coerce.number().int().default(3000),
    S3_BUCKET_PIPELINE: z.string().min(1),
  })
  .parse(process.env);

const database = openDatabase({ log }, env);
const contract = createContractSource({
  bucket: env.S3_BUCKET_PIPELINE,
  now,
  s3: withS3Retry(
    { sleep: (ms, signal) => sleep(ms, undefined, signal ? { signal } : {}) },
    createS3Client({ fetch: globalThis.fetch, now }, s3OptionsFromEnv(env)),
  ),
});
const botOptions = (
  name: string,
  baseUrl: string,
  credential: string,
): BotOptions => ({
  baseUrl,
  contract,
  createTransport: () =>
    env.HOLODORI_PROXY_URL
      ? new HttpConnectHttp2Transport({ proxyUrl: env.HOLODORI_PROXY_URL })
      : new Http2Transport(),
  credential,
  log,
  name,
});
const accounts = [
  botOptions('bot-1', env.GAME_BOT_1_URL, env.GAME_BOT_1_CREDENTIAL),
  ...(env.GAME_BOT_2_URL && env.GAME_BOT_2_CREDENTIAL
    ? [botOptions('bot-2', env.GAME_BOT_2_URL, env.GAME_BOT_2_CREDENTIAL)]
    : []),
];

const pool = createPool();
const store = createPlayerStore(database.db);
const players = createPlayers({
  boundPlayers: async () => {
    const response = await fetch(
      `${env.ACCOUNT_URL}/internal/v1/bound-players`,
      {
        headers: { Authorization: `Bearer ${env.INTERNAL_TOKEN}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return ((await response.json()) as BoundPlayersResponse).playerIds;
  },
  log,
  now,
  pool,
  store,
});

const leaveGame = async () => {
  players.stopBackground();
  await pool.close();
};
const leadership = startLeadership({
  connect: database.dedicated,
  log,
  onGain: () => {
    pool.open(accounts.map(createBot));
    players.startBackground();
  },
  onLoss: leaveGame,
});
const statsTimer = setInterval(
  () => log('info', 'game lookups in the last hour', { ...pool.takeStats() }),
  HOUR,
);

runService({
  app: createApp({
    internalToken: env.INTERNAL_TOKEN,
    isAvailable: pool.isAvailable,
    log,
    players,
    ready: database.ping,
    store,
  }),
  close: async () => {
    clearInterval(statsTimer);
    await leaveGame();
    await leadership.stop();
    await database.close();
  },
  log,
  name: 'game-gateway',
  port: env.PORT,
  revision: env.GIT_SHA,
});
