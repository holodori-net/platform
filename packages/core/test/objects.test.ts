import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  immutableCacheControl,
  objectKey,
  putContentObject,
} from '../src/objects.ts';
import { fakeS3Client } from './fixtures/s3.ts';

const hello = new TextEncoder().encode('hello');
const helloSha =
  '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';

test('objectKey shards by the first two hex digits', () => {
  assert.equal(objectKey(helloSha, 'webp'), `objects/2c/${helloSha}.webp`);
  assert.throws(() => objectKey('xyz', 'webp'));
  assert.throws(() => objectKey(helloSha, '../x'));
});

test('putContentObject stores once under the content hash', async () => {
  const { fake, s3 } = fakeS3Client();
  const first = await putContentObject({ s3 }, 'assets', hello, {
    contentType: 'text/plain',
    ext: 'txt',
  });
  assert.deepEqual(first, {
    bytes: 5,
    created: true,
    key: `objects/2c/${helloSha}.txt`,
    sha256: helloSha,
  });
  assert.equal(
    fake.objects.get(`assets/${first.key}`)!.headers['cache-control'],
    immutableCacheControl,
  );
  const again = await putContentObject({ s3 }, 'assets', hello, {
    contentType: 'text/plain',
    ext: 'txt',
  });
  assert.equal(again.created, false);
  assert.equal(fake.requests.filter((r) => r.method === 'PUT').length, 1);
});
