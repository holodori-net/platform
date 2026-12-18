import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyPayloadHash, signV4, uriEncode } from '../src/sigv4.ts';

// The GET Object example from the AWS Signature Version 4 documentation for
// Amazon S3 ("Example: GET Object").
test('signV4 matches the AWS documentation example', () => {
  const headers = signV4({
    credentials: {
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    },
    headers: { range: 'bytes=0-9' },
    method: 'GET',
    now: new Date('2013-05-24T00:00:00Z'),
    payloadHash: emptyPayloadHash,
    region: 'us-east-1',
    url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
  });
  assert.equal(
    headers.authorization,
    'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
  );
  assert.equal(headers['x-amz-date'], '20130524T000000Z');
});

test('uriEncode escapes the characters encodeURIComponent keeps', () => {
  assert.equal(uriEncode("a b!'()*~"), 'a%20b%21%27%28%29%2A~');
});
