import {
  createS3Client,
  loadConfig,
  log,
  s3EnvSchema,
  s3OptionsFromEnv,
  withS3Retry,
} from '@holodori/core';
import { serve } from '@hono/node-server';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

import { createApp } from './app.ts';
import { createDataStore } from './store.ts';

const config = loadConfig(
  s3EnvSchema.extend({
    GIT_SHA: z.string().default('dev'),
    PORT: z.coerce.number().int().default(3000),
    /** How often `data/current.json` is checked, besides /internal/reload. */
    REFRESH_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
    S3_BUCKET_PIPELINE: z.string().min(1),
  }),
);

const now = () => new Date();
const store = createDataStore(
  {
    bucket: config.S3_BUCKET_PIPELINE,
    log,
    s3: withS3Retry(
      { sleep: (ms, signal) => sleep(ms, undefined, signal ? { signal } : {}) },
      createS3Client(
        { fetch: globalThis.fetch, now },
        s3OptionsFromEnv(config),
      ),
    ),
  },
  { now },
);

const refresh = () =>
  store.refresh().catch((error: unknown) =>
    log('error', 'data refresh failed', {
      error: error instanceof Error ? error.message : String(error),
    }),
  );
// Serve /healthz right away; data endpoints answer 503 until the first load.
void refresh();
const timer = setInterval(refresh, config.REFRESH_INTERVAL_MS);

const server = serve(
  {
    fetch: createApp({ revision: config.GIT_SHA, store }).fetch,
    port: config.PORT,
  },
  (info) =>
    log('info', 'api listening', { port: info.port, revision: config.GIT_SHA }),
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    clearInterval(timer);
    server.close(() => process.exit(0));
  });
}
