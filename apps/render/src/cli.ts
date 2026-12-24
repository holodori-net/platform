#!/usr/bin/env node
import { loadConfig, log, stableJson, writeDone } from '@holodori/core';
import { renderImagesKey } from '@holodori/game-data';
import { renderPrefix } from '@holodori/og/job';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { z } from 'zod';

import { renderEnvSchema } from './config.ts';
import { createContext } from './context.ts';
import { fixedImages, pregen } from './pregen.ts';
import { createApi } from './sources.ts';

// render pregen --master <masterVersion> [--key <key>]: once the API serves
// that data version, draws every fixed link preview of it into the store
// (og/{key}.jpg), skipping those it has. With --key (the orchestrator's job)
// it then writes render/{masterVersion}/ in the pipeline bucket: images.json
// (which images are current, for the sweep) and _done.json.

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { key: { type: 'string' }, master: { type: 'string' } },
});
if (positionals[0] !== 'pregen' || !values.master) {
  process.stderr.write(
    'Usage: render pregen --master <masterVersion> [--key <key>]\n',
  );
  process.exit(2);
}
const masterVersion = values.master;

const config = loadConfig(
  renderEnvSchema.extend({
    /** How long to wait for the API to serve the version. */
    RENDER_WAIT_SECONDS: z.coerce.number().int().min(0).default(600),
    S3_BUCKET_PIPELINE: z.string().min(1).default('pipeline'),
  }),
);
const context = await createContext(config);
if (!context.s3) throw new Error('The pregen command needs S3 settings');

// The API reloads a new data version within a minute of its publication,
// and the job may start sooner; the answer is read fresh each time.
const metaUrl = `${config.RENDER_API_BASE.replace(/\/+$/, '')}/meta`;
const deadline = Date.now() + config.RENDER_WAIT_SECONDS * 1000;
for (;;) {
  const served = await fetch(metaUrl)
    .then(async (response) =>
      response.ok
        ? ((await response.json()) as { masterVersion: string }).masterVersion
        : `HTTP ${response.status}`,
    )
    .catch((error: unknown) => String(error));
  if (served === masterVersion) break;
  if (Date.now() >= deadline)
    throw new Error(
      `The API serves ${served}, not ${masterVersion}; nothing drawn`,
    );
  log('info', 'waiting for the API to serve the version', {
    masterVersion,
    served,
  });
  await sleep(10_000);
}

const api = createApi(
  { fetch: globalThis.fetch, now: Date.now, sleep },
  {
    attempts: 5,
    base: config.RENDER_API_BASE,
    retryDelayMs: 1000,
    ttlMs: 10 * 60_000,
  },
);

const images = await fixedImages(api, Date.now());
log('info', 'pregen started', { images: images.length, masterVersion });
const { keys, summary } = await pregen(
  { log, prepare: (image) => context.renderer.prepare(image) },
  { images, masterVersion, workers: config.RENDER_CONCURRENCY * 2 },
);
log('info', 'pregen finished', { ...summary });
if (summary.failed > 0) process.exit(1);
if (values.key) {
  await context.s3.put(
    config.S3_BUCKET_PIPELINE,
    renderImagesKey(masterVersion),
    stableJson({ images: keys, key: values.key }),
    { cacheControl: 'no-cache', contentType: 'application/json' },
  );
  await writeDone(
    { bucket: config.S3_BUCKET_PIPELINE, s3: context.s3 },
    renderPrefix(masterVersion),
    {
      key: values.key,
      runId: new Date().toISOString(),
      schemaVersion: 1,
    },
  );
}
