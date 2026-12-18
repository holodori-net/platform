import type { S3Client } from '@holodori/core';
import type { OgBuildDeps, OgPictureOptions } from '@holodori/og/build';

import { stableJson } from '@holodori/core';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ImageStore } from './renderer.ts';

import { createLru } from './lru.ts';

export class ApiError extends Error {
  readonly statusCode: number;
  constructor(url: string, statusCode: number) {
    super(`${url}: HTTP ${statusCode}`);
    this.statusCode = statusCode;
  }
}

/**
 * Reads the API. Answers are kept for a short while: one batch of images
 * (pregen, or a page's few previews) reads the same lists many times.
 */
export function createApi(
  deps: { fetch: typeof globalThis.fetch; now: () => number },
  options: { base: string; ttlMs: number },
): OgBuildDeps['api'] {
  const cache = createLru<string, { at: number; value: Promise<unknown> }>(256);
  const base = options.base.replace(/\/+$/, '');
  return <T>(path: string, query: Record<string, string>) => {
    const url = `${base}${path}?${new URLSearchParams(Object.entries(query).sort())}`;
    const hit = cache.get(url);
    if (hit && deps.now() - hit.at < options.ttlMs)
      return hit.value as Promise<T>;
    const value = (async () => {
      // A network failure reads as 503: the API cannot be reached for now.
      const response = await deps.fetch(url).catch(() => {
        throw new ApiError(url, 503);
      });
      if (!response.ok) throw new ApiError(url, response.status);
      return (await response.json()) as T;
    })();
    value.catch(() => cache.delete(url));
    cache.set(url, { at: deps.now(), value });
    return value;
  };
}

/** Reads asset files from the assets bucket, or over HTTP from the asset domain. */
export function createAssetReader(
  deps: { fetch: typeof globalThis.fetch; s3: S3Client | undefined },
  options: { base: string | undefined; bucket: string },
): OgBuildDeps['asset'] {
  return async (path) => {
    if (deps.s3) {
      const object = await deps.s3.get(options.bucket, path);
      if (!object) return null;
      return {
        bytes: object.body,
        type: object.contentType ?? typeFromPath(path),
      };
    }
    if (!options.base)
      throw new Error('Neither S3 nor RENDER_ASSETS_BASE is configured');
    const response = await deps.fetch(
      `${options.base.replace(/\/+$/, '')}/${path}`,
    );
    if (!response.ok) return null;
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      type: response.headers.get('content-type') ?? typeFromPath(path),
    };
  };
}

function typeFromPath(path: string): string {
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.jpg')) return 'image/jpeg';
  return 'image/webp';
}

/** The website's files the images carry, from a folder (see the Dockerfile). */
export function createSiteFiles(dir: string): OgBuildDeps['file'] {
  const cache = new Map<string, Promise<Uint8Array | undefined>>();
  return (name) => {
    let file = cache.get(name);
    if (!file) {
      file = readFile(join(dir, name)).then(
        (bytes) => new Uint8Array(bytes),
        () => undefined,
      );
      cache.set(name, file);
    }
    return file;
  };
}

/** Scaled pictures, kept: the same icons and art return in many images. */
export function cachedPictures(
  picture: OgBuildDeps['picture'],
  size: number,
): OgBuildDeps['picture'] {
  const cache = createLru<string, Promise<string>>(size);
  return (bytes, type, options: OgPictureOptions) => {
    const id = createHash('sha1').update(bytes).digest('hex');
    const key = stableJson({ id, options, type });
    let source = cache.get(key);
    if (!source) {
      source = picture(bytes, type, options);
      source.catch(() => cache.delete(key));
      cache.set(key, source);
    }
    return source;
  };
}

/** Asset files, kept: their paths name their content, so they never change. */
export function cachedAssets(
  asset: OgBuildDeps['asset'],
  size: number,
): OgBuildDeps['asset'] {
  const cache = createLru<string, ReturnType<OgBuildDeps['asset']>>(size);
  return (path) => {
    let file = cache.get(path);
    if (!file) {
      file = asset(path);
      file.catch(() => cache.delete(path));
      cache.set(path, file);
    }
    return file;
  };
}

/** Finished images in a bucket, as `og/{key}.jpg`. */
export function createS3ImageStore(s3: S3Client, bucket: string): ImageStore {
  const path = (key: string) => `og/${key}.jpg`;
  return {
    async get(key) {
      return (await s3.get(bucket, path(key)))?.body;
    },
    has: (key) => s3.has(bucket, path(key)),
    put: (key, bytes) =>
      s3.put(bucket, path(key), bytes, {
        cacheControl: 'public, max-age=31536000, immutable',
        contentType: 'image/jpeg',
      }),
  };
}
