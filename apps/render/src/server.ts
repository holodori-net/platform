import { loadConfig, log } from '@holodori/core';
import { serve } from '@hono/node-server';
import { z } from 'zod';

import { createApp } from './app.ts';
import { renderEnvSchema } from './config.ts';
import { createContext } from './context.ts';

const config = loadConfig(
  renderEnvSchema.extend({
    GIT_SHA: z.string().default('dev'),
    PORT: z.coerce.number().int().default(3000),
  }),
);
const context = await createContext(config);

const server = serve(
  {
    fetch: createApp({
      dataVersion: context.dataVersion,
      log,
      queue: context.queue,
      render: (image, scale, options) =>
        context.renderer.render(image, scale, options),
      revision: config.GIT_SHA,
    }).fetch,
    port: config.PORT,
  },
  (info) =>
    log('info', 'render listening', {
      concurrency: config.RENDER_CONCURRENCY,
      port: info.port,
      revision: config.GIT_SHA,
      store: context.store ? config.S3_BUCKET_OG : null,
    }),
);

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => server.close(() => process.exit(0)));
