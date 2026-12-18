import { createS3Client } from '../../src/s3.ts';
import { fakeS3 } from './fake-s3.ts';

/** A client on an in-memory fake S3, with a fixed or supplied clock. */
export function fakeS3Client(
  now: () => Date = () => new Date('2026-12-14T00:00:00Z'),
) {
  const fake = fakeS3();
  const s3 = createS3Client(
    { fetch: fake.fetch, now },
    {
      credentials: { accessKeyId: 'id', secretAccessKey: 'secret' },
      endpoint: 'https://s3.example',
      region: 'garage',
    },
  );
  return { fake, s3 };
}

export const readJson = (
  fake: ReturnType<typeof fakeS3>,
  id: string,
): unknown => JSON.parse(new TextDecoder().decode(fake.objects.get(id)!.body));
