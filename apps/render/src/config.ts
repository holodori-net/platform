import { s3EnvSchema } from '@holodori/core';
import { z } from 'zod';

const positive = z.coerce.number().int().positive();

/**
 * The rendering service's settings. Without S3 settings, pictures are read
 * from the asset domain and finished images are kept in memory only (local
 * runs and comparisons).
 */
export const renderEnvSchema = z.object({
  ...s3EnvSchema.partial().shape,
  /** The API, such as `https://api.example.com/api/v1`. */
  RENDER_API_BASE: z.url(),
  /** The asset domain, read when S3 is not configured. */
  RENDER_ASSETS_BASE: z.url().optional(),
  /** Images drawn at the same time (each takes a core while drawing). */
  RENDER_CONCURRENCY: positive.default(2),
  /** Where the fonts are (scripts/fonts.mjs). */
  RENDER_FONT_DIR: z.string().min(1).default('fonts'),
  /** Finished images kept in memory. */
  RENDER_MEMORY_CACHE: z.coerce.number().int().min(0).default(64),
  /** Requests that may wait for a free slot before 503. */
  RENDER_QUEUE_MAX: z.coerce.number().int().min(0).default(8),
  /** How long a request may wait for a free slot before 503. */
  RENDER_QUEUE_TIMEOUT_MS: positive.default(15_000),
  /** The website's own files (icon-192.png, game/*.webp, og/rare-star.png). */
  RENDER_SITE_DIR: z.string().min(1).default('site'),
  /** Read for the pictures (`objects/…`). */
  S3_BUCKET_ASSETS: z.string().min(1).default('assets'),
  /** Where finished images are kept, under `og/`. */
  S3_BUCKET_OG: z.string().min(1).default('assets'),
});

export type RenderConfig = z.infer<typeof renderEnvSchema>;
