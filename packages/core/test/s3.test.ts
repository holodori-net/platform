import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createS3Client, S3Error } from '../src/s3.ts';
import { fakeS3 } from './fixtures/fake-s3.ts';

const options = {
  credentials: { accessKeyId: 'id', secretAccessKey: 'secret' },
  endpoint: 'https://s3.example/',
  region: 'garage',
};

function client(pageSize?: number) {
  const fake = fakeS3(pageSize ? { pageSize } : {});
  const s3 = createS3Client(
    { fetch: fake.fetch, now: () => new Date('2026-12-14T00:00:00Z') },
    options,
  );
  return { fake, s3 };
}

test('put stores the body with its headers and get reads it back', async () => {
  const { fake, s3 } = client();
  await s3.put('assets', 'a b/c+d.json', '{"x":1}', {
    cacheControl: 'no-cache',
    contentType: 'application/json',
  });
  const put = fake.requests[0]!;
  assert.equal(put.url.pathname, '/assets/a%20b/c%2Bd.json');
  assert.match(put.headers.get('authorization')!, /^AWS4-HMAC-SHA256 /);
  assert.equal(put.headers.get('host'), null);
  const object = await s3.get('assets', 'a b/c+d.json');
  assert.equal(new TextDecoder().decode(object!.body), '{"x":1}');
  assert.equal(object!.contentType, 'application/json');
  assert.equal(await s3.has('assets', 'a b/c+d.json'), true);
});

test('a missing key reads as undefined and does not exist', async () => {
  const { s3 } = client();
  assert.equal(await s3.get('assets', 'nope'), undefined);
  assert.equal(await s3.has('assets', 'nope'), false);
});

test('list follows continuation tokens and decodes keys', async () => {
  const { s3 } = client(2);
  for (const key of ['p/1', 'p/2', 'p/a&b', 'q/1']) await s3.put('b', key, 'x');
  const keys = [];
  for await (const entry of s3.list('b', 'p/')) keys.push(entry.key);
  assert.deepEqual(keys, ['p/1', 'p/2', 'p/a&b']);
});

test('failures raise S3Error with the status and code', async () => {
  const { fake, s3 } = client();
  fake.failNext('PUT', 500);
  await assert.rejects(s3.put('b', 'k', 'x'), (error: unknown) => {
    assert.ok(error instanceof S3Error);
    assert.equal(error.status, 500);
    assert.equal(error.code, 'InternalError');
    return true;
  });
});
