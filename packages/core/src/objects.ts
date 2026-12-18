import type { S3Client } from './s3.ts';

import { sha256Hex } from './sigv4.ts';

export interface ObjectStoreDeps {
  s3: S3Client;
}

export interface StoredObject {
  bytes: number;
  /** False when an object with the same content was already stored. */
  created: boolean;
  /** Bucket key, also the path under the assets domain. */
  key: string;
  sha256: string;
}

export const immutableCacheControl = 'public, max-age=31536000, immutable';

/** `objects/{first two hex digits}/{sha256}.{ext}` (docs/architecture.md). */
export function objectKey(sha256: string, ext: string): string {
  if (!/^[0-9a-f]{64}$/.test(sha256))
    throw new Error(`Not a SHA-256 hex digest: ${sha256}`);
  if (!/^[a-z0-9]+$/.test(ext)) throw new Error(`Invalid extension: ${ext}`);
  return `objects/${sha256.slice(0, 2)}/${sha256}.${ext}`;
}

/**
 * Stores `body` under its content hash. Objects are never overwritten: an
 * existing key is left as is, so retries and parallel writers are safe.
 */
export async function putContentObject(
  deps: ObjectStoreDeps,
  bucket: string,
  body: Uint8Array,
  options: { contentType: string; ext: string },
): Promise<StoredObject> {
  const sha256 = sha256Hex(body);
  const key = objectKey(sha256, options.ext);
  const stored = { bytes: body.byteLength, key, sha256 };
  if (await deps.s3.has(bucket, key)) return { ...stored, created: false };
  await deps.s3.put(bucket, key, body, {
    cacheControl: immutableCacheControl,
    contentType: options.contentType,
  });
  return { ...stored, created: true };
}
