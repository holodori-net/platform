import type { S3Client } from '@holodori/core';

import { z } from 'zod';

/** What a client needs to talk to the current version of the game. */
export interface GameContract {
  apiSecret: string;
  versionCode: number;
  versionName: string;
}

const manifestSchema = z.object({
  app: z.object({
    versionCode: z.number().int().positive(),
    versionName: z.string().min(1),
  }),
  keys: z.object({ apiSecret: z.string().min(1) }),
  schemaVersion: z.literal(1),
});

const CHECK_MS = 10 * 60_000;

/**
 * The newest finished contract of the data pipeline (`contract/{versionCode}/`
 * with a `_done.json`), looked for every ten minutes. If storage cannot be
 * read, the last one stays in use.
 */
export function createContractSource(deps: {
  bucket: string;
  now: () => Date;
  s3: Pick<S3Client, 'get' | 'list'>;
}): () => Promise<GameContract> {
  let current: GameContract | undefined;
  let checkedAt = -Infinity;
  let checking: Promise<void> | undefined;

  async function check(): Promise<void> {
    let newest = 0;
    for await (const { key } of deps.s3.list(deps.bucket, 'contract/')) {
      const match = /^contract\/(\d+)\/_done\.json$/.exec(key);
      if (match) newest = Math.max(newest, Number(match[1]));
    }
    if (newest === 0) throw new Error('storage holds no finished contract');
    if (newest !== current?.versionCode) {
      const object = await deps.s3.get(
        deps.bucket,
        `contract/${newest}/manifest.json`,
      );
      if (!object) throw new Error(`contract ${newest} has no manifest`);
      // The manifest holds a key: parse errors must not quote it.
      const manifest = manifestSchema.safeParse(
        JSON.parse(new TextDecoder().decode(object.body)),
      );
      if (!manifest.success)
        throw new Error(`the manifest of contract ${newest} is not valid`);
      current = {
        apiSecret: manifest.data.keys.apiSecret,
        versionCode: newest,
        versionName: manifest.data.app.versionName,
      };
    }
    checkedAt = deps.now().getTime();
  }

  return async () => {
    if (deps.now().getTime() - checkedAt >= CHECK_MS) {
      checking ??= check().finally(() => {
        checking = undefined;
      });
      if (current) await checking.catch(() => undefined);
      else await checking;
    }
    return current!;
  };
}
