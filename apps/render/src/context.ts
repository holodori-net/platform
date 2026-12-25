import {
  createS3Client,
  log,
  s3OptionsFromEnv,
  withS3Retry,
} from '@holodori/core';
import { createOgBuilder } from '@holodori/og/build';
import { setTimeout as sleep } from 'node:timers/promises';

import type { RenderConfig } from './config.ts';

import { createDataVersion } from './data-version.ts';
import { drawJpeg, pictureSource } from './draw.ts';
import { loadFonts } from './fonts.ts';
import { createQueue } from './queue.ts';
import { createRenderer } from './renderer.ts';
import {
  cachedAssets,
  cachedPictures,
  createApi,
  createAssetReader,
  createS3ImageStore,
  createSiteFiles,
} from './sources.ts';

/** Everything the server and the CLI share, wired from the settings. */
export async function createContext(config: RenderConfig) {
  const s3 =
    config.AWS_ACCESS_KEY_ID &&
    config.AWS_SECRET_ACCESS_KEY &&
    config.S3_ENDPOINT &&
    config.S3_REGION
      ? withS3Retry(
          {
            sleep: (ms, signal) =>
              sleep(ms, undefined, signal ? { signal } : {}),
          },
          createS3Client(
            { fetch: globalThis.fetch, now: () => new Date() },
            s3OptionsFromEnv({
              AWS_ACCESS_KEY_ID: config.AWS_ACCESS_KEY_ID,
              AWS_SECRET_ACCESS_KEY: config.AWS_SECRET_ACCESS_KEY,
              S3_ENDPOINT: config.S3_ENDPOINT,
              S3_REGION: config.S3_REGION,
            }),
          ),
        )
      : undefined;
  const fonts = await loadFonts(config.RENDER_FONT_DIR);
  const ttlMs = 60_000;
  const api = createApi(
    { fetch: globalThis.fetch, now: Date.now, sleep },
    // Up to 15 s of waiting covers an API rollout.
    {
      attempts: 5,
      base: config.RENDER_API_BASE,
      retryDelayMs: 1000,
      ttlMs,
    },
  );
  const dataVersion = createDataVersion(
    {
      current: async () =>
        (await api<{ masterVersion: string }>('/meta', {})).masterVersion,
      now: Date.now,
    },
    { ttlMs },
  );
  const builder = createOgBuilder({
    api,
    asset: cachedAssets(
      createAssetReader(
        { fetch: globalThis.fetch, s3 },
        { base: config.RENDER_ASSETS_BASE, bucket: config.S3_BUCKET_ASSETS },
      ),
      // Card art is about 2 MB; recent files only.
      16,
    ),
    file: createSiteFiles(config.RENDER_SITE_DIR),
    picture: cachedPictures(pictureSource, 512),
  });
  const queue = createQueue({
    concurrency: config.RENDER_CONCURRENCY,
    maxWaiting: config.RENDER_QUEUE_MAX,
    maxWaitMs: config.RENDER_QUEUE_TIMEOUT_MS,
  });
  const store = s3 ? createS3ImageStore(s3, config.S3_BUCKET_OG) : undefined;
  const renderer = createRenderer(
    {
      build: (image, scale) => builder.build(image, scale),
      draw: (tree, quality, scale) => drawJpeg(tree, { fonts, quality, scale }),
      log,
      queue,
      store,
    },
    { memoryCache: config.RENDER_MEMORY_CACHE },
  );
  return { builder, dataVersion, queue, renderer, s3, store };
}
