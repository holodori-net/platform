import type { S3Client } from '@holodori/core';

import { z } from 'zod';

import type { GachaData } from '../model/gachas.ts';
import type { LocalizedText } from '../model/localized-text.ts';

import { gameLocales } from '../language.ts';
import { sortGachas } from '../model/gachas.ts';

/**
 * The archive of the game's gacha list, which `@holodori/archive` keeps under
 * `archive/` of the pipeline bucket. Whatever is read here must be covered by
 * that package's `gachaDigest`, or a change to it would not rebuild the data.
 */
const ARCHIVE_PREFIX = 'archive';

const indexSchema = z.object({ knownGachaIds: z.array(z.string().min(1)) });

/** Epoch milliseconds as a decimal string; `0` or empty means none. */
const time = z
  .string()
  .regex(/^\d*$/)
  .transform((value) =>
    Number(value) > 0 ? new Date(Number(value)).toISOString() : null,
  );

const metadataSchema = z.object({
  cardIds: z.array(z.string()).nullable(),
  endTime: time,
  gachaId: z.string().min(1),
  pickupCardIds: z
    .array(z.string())
    .nullable()
    .transform((ids) => ids ?? []),
  startTime: time,
});

const textSchema = z.object({ name: z.string() });

export interface GachaArchiveDeps {
  /** The pipeline bucket. */
  bucket: string;
  s3: S3Client;
}

async function getJson<T>(
  deps: GachaArchiveDeps,
  path: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const key = `${ARCHIVE_PREFIX}/${path}`;
  const object = await deps.s3.get(deps.bucket, key);
  if (!object) throw new Error(`gacha archive: ${key} is missing`);
  return schema.parse(JSON.parse(new TextDecoder().decode(object.body)));
}

const stateSchema = z.object({ gachaRevision: z.string().min(1) });

/**
 * The revision of the archived gachas, which `@holodori/archive` records in
 * `archive/state.json` whenever the archive changes; it is part of the data
 * build's key. Throws while the archive has none.
 */
export async function readGachaRevision(
  deps: GachaArchiveDeps,
): Promise<string> {
  return (await getJson(deps, 'state.json', stateSchema)).gachaRevision;
}

/** Every gacha of the archive, with its name in every game locale. */
export async function readGachas(deps: GachaArchiveDeps): Promise<GachaData[]> {
  const gachas: GachaData[] = [];
  const { knownGachaIds } = await getJson(deps, 'index.json', indexSchema);
  for (const id of knownGachaIds) {
    const at = (file: string) => `gachas/${id}/${file}`;
    const [metadata, ...texts] = await Promise.all([
      getJson(deps, at('metadata.json'), metadataSchema),
      ...gameLocales.map((locale) =>
        getJson(deps, at(`${locale}.json`), textSchema),
      ),
    ]);
    if (metadata.gachaId !== id)
      throw new Error(`gacha archive: ${id} holds ${metadata.gachaId}`);
    gachas.push({
      cardIds: metadata.cardIds,
      endAt: metadata.endTime,
      id,
      name: Object.fromEntries(
        gameLocales.map((locale, index) => [locale, texts[index]!.name]),
      ) as LocalizedText,
      pickupCardIds: metadata.pickupCardIds,
      startAt: metadata.startTime,
    });
  }
  return sortGachas(gachas);
}
