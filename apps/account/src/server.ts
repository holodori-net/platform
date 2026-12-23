import {
  databaseEnvSchema,
  openDatabase,
  runService,
  serviceLog,
} from '@holodori/server-kit';
import { z } from 'zod';

import { createApp } from './app.ts';
import { startCleanUp } from './cleanup.ts';
import { createGateway } from './gateway.ts';
import { createGoogle } from './google.ts';
import { createInternalApp } from './internal.ts';
import { createKeys } from './keys.ts';

const env = databaseEnvSchema
  .extend({
    ACCOUNT_SECRET: z.string().min(32),
    COOKIE_DOMAIN: z.string().min(1).default('holodori.net'),
    COOKIE_NAME: z
      .string()
      .startsWith('__Secure-')
      .default('__Secure-hd_session'),
    GAME_GATEWAY_URL: z.url(),
    GIT_SHA: z.string().default('dev'),
    GOOGLE_CLIENT_ID: z.string().min(1),
    GOOGLE_CLIENT_SECRET: z.string().min(1),
    INTERNAL_PORT: z.coerce.number().int().default(3001),
    PORT: z.coerce.number().int().default(3000),
    PUBLIC_URL: z.url().default('https://account-api.holodori.net'),
    WEB_ORIGIN: z.url().default('https://www.holodori.net'),
  })
  .parse(process.env);

const database = openDatabase({ log: serviceLog }, env);
const app = createApp({
  cookie: { domain: env.COOKIE_DOMAIN, name: env.COOKIE_NAME },
  db: database.db,
  gateway: createGateway({ baseUrl: env.GAME_GATEWAY_URL }),
  google: createGoogle({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: `${env.PUBLIC_URL}/auth/google/callback`,
  }),
  keys: createKeys(env.ACCOUNT_SECRET),
  log: serviceLog,
  ready: database.ping,
  webOrigin: env.WEB_ORIGIN,
});
const stopCleanUp = startCleanUp({ db: database.db, log: serviceLog });

runService({
  app,
  close: () => {
    stopCleanUp();
    return database.close();
  },
  internal: {
    app: createInternalApp({
      db: database.db,
      log: serviceLog,
      ready: database.ping,
    }),
    port: env.INTERNAL_PORT,
  },
  log: serviceLog,
  name: 'account',
  port: env.PORT,
  revision: env.GIT_SHA,
});
