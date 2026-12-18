import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isRetryableS3Error,
  type S3Client,
  S3Error,
  withS3Retry,
} from '../src/s3.ts';

function flaky(failures: unknown[]) {
  const calls: string[] = [];
  const next = () => {
    const error = failures.shift();
    if (error) throw error;
  };
  const client: S3Client = {
    delete: async (_bucket, key) => {
      calls.push(`delete ${key}`);
      next();
    },
    get: async (_bucket, key) => {
      calls.push(`get ${key}`);
      next();
      return undefined;
    },
    has: async (_bucket, key) => {
      calls.push(`has ${key}`);
      next();
      return true;
    },
    async *list(_bucket, prefix) {
      calls.push(`list ${prefix}`);
      yield { etag: 'a', key: `${prefix}a`, size: 1 };
      next();
      yield { etag: 'b', key: `${prefix}b`, size: 1 };
    },
    put: async (_bucket, key) => {
      calls.push(`put ${key}`);
      next();
    },
  };
  return { calls, client };
}

const throttled = () => new S3Error('slow down', 429, undefined);

test('retries throttling with exponential backoff', async () => {
  const { calls, client } = flaky([throttled(), throttled()]);
  const sleeps: number[] = [];
  const s3 = withS3Retry({ sleep: async (ms) => void sleeps.push(ms) }, client);
  await s3.put('pipeline', 'k', 'body');
  assert.deepEqual(calls, ['put k', 'put k', 'put k']);
  assert.deepEqual(sleeps, [1000, 2000]);
});

test('does not retry client errors', async () => {
  const { calls, client } = flaky([new S3Error('denied', 403, 'AccessDenied')]);
  const s3 = withS3Retry({ sleep: async () => {} }, client);
  await assert.rejects(s3.get('pipeline', 'k'), { status: 403 });
  assert.deepEqual(calls, ['get k']);
});

test('gives up after the last attempt', async () => {
  const { calls, client } = flaky([throttled(), throttled(), throttled()]);
  const s3 = withS3Retry({ sleep: async () => {} }, client, {
    attempts: 2,
    baseDelayMs: 1,
  });
  await assert.rejects(s3.has('pipeline', 'k'), { status: 429 });
  assert.equal(calls.length, 2);
});

test('restarts a listing that fails part way', async () => {
  const { calls, client } = flaky([new TypeError('fetch failed')]);
  const s3 = withS3Retry({ sleep: async () => {} }, client);
  const keys: string[] = [];
  for await (const object of s3.list('pipeline', 'p/')) keys.push(object.key);
  assert.deepEqual(keys, ['p/a', 'p/b']);
  assert.deepEqual(calls, ['list p/', 'list p/']);
});

test('classifies retryable errors', () => {
  assert.equal(isRetryableS3Error(throttled()), true);
  assert.equal(isRetryableS3Error(new S3Error('x', 503, undefined)), true);
  assert.equal(isRetryableS3Error(new S3Error('x', 404, undefined)), false);
  assert.equal(isRetryableS3Error(new TypeError('fetch failed')), true);
  assert.equal(isRetryableS3Error(new Error('other')), false);
});
