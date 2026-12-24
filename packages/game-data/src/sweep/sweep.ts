import {
  type log,
  readDone,
  recordRun,
  type S3Client,
  stableJson,
  writeDone,
} from '@holodori/core';
import { gunzipSync, gzipSync } from 'node:zlib';
import { z } from 'zod';

import {
  currentSchema,
  dataKeys,
  dataPrefix,
  versionsSchema,
} from '../files.ts';
import {
  renderImagesKey,
  renderImagesSchema,
  SWEEP_DUE_KEY,
  SWEEP_LIST_KEY,
  SWEEP_MARKS_KEY,
  SWEEP_PREFIX,
  SWEEP_PURGE_PREFIX,
  SWEEP_REPORT_KEY,
  SWEEP_VERSION,
  sweepKey,
  type SweepMode,
} from './keys.ts';
import { pinnedObjects } from './pinned.ts';
import {
  type KeptReason,
  planSweep,
  type StoredObject,
  type SweepPlan,
} from './plan.ts';

/** Data versions whose files keep their objects, besides the live one. */
export const PROTECTED_VERSIONS = 3;

/** Keys per purge file, so the orchestrator can work them off in parts. */
const PURGE_CHUNK = 1000;

const CONCURRENCY = 16;

/** Unused files of each category a sweep names in its log. */
const LOGGED_KEYS = 50;

/** The only keys a sweep may ever delete, all in the assets bucket. */
const deletable =
  /^(?:objects\/([0-9a-f]{2})\/\1[0-9a-f]{62}\.[a-z0-9]+|og\/[0-9a-f]{64}\.jpg)$/;

const objectPath = /objects\/[0-9a-f]{2}\/[0-9a-f]{64}\.[a-z0-9]+/g;
/** A Live2D model names its files relative to its own object. */
const siblingPath = /\.\.\/([0-9a-f]{2}\/[0-9a-f]{64}\.[a-z0-9]+)/g;
const isModel = (name: string) => name.endsWith('.model3.json');

const objectKeySchema = z
  .string()
  .regex(/^objects\/[0-9a-f]{2}\/[0-9a-f]{64}\.[a-z0-9]+$/);

/** `lookup/{revision}.json`: logical name → object key of one asset revision. */
const lookupSchema = z.object({
  files: z.record(z.string(), objectKeySchema),
  revisionId: z.string(),
});

/** `assets/_changes/{runId}.json.gz`, written by the tools' asset export. */
const changesSchema = z.object({
  kept: z.record(
    objectKeySchema,
    z.object({
      name: z.string(),
      reason: z.enum(['gone', 'source-changed', 'unknown']),
    }),
  ),
  replaced: z.record(objectKeySchema, z.string()),
  schemaVersion: z.literal(1),
});

const marksSchema = z.object({
  marks: z.record(z.string(), z.iso.datetime()),
});

/** The sweep found something it must not go on with; nothing was deleted. */
export class SweepRefusedError extends Error {
  override name = 'SweepRefusedError';
}

export interface SweepDeps {
  assetsBucket: string;
  bucket: string;
  log: typeof log;
  now: () => Date;
  s3: S3Client;
}

export interface SweepOptions extends SweepMode {
  /** The live data version the pregen job ran for. */
  masterVersion: string;
  /** The key of that pregen job. */
  renderKey: string;
}

export interface SweepReport {
  categories: SweepPlan['categories'];
  deleted: { bytes: number; count: number };
  deletes: boolean;
  due: { bytes: number; count: number };
  finishedAt: string;
  nextDueAt: null | string;
  objects: { bytes: number; count: number };
  /** Whether the current link preview images were known. */
  previewsKnown: boolean;
  /** Data versions and asset revisions whose objects are protected. */
  protectedRevisions: string[];
  protectedVersions: string[];
  /** Why a deleting sweep would stop, when this one only lists. */
  refusal?: string;
}

const total = (objects: readonly StoredObject[]) => ({
  bytes: objects.reduce((sum, { size }) => sum + size, 0),
  count: objects.length,
});

async function forEach<T>(
  items: readonly T[],
  run: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await run(items[next++]!);
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}

/** The text of an object, unpacked when it is stored compressed and the transfer did not unpack it. */
async function readText(
  s3: S3Client,
  bucket: string,
  key: string,
): Promise<string | undefined> {
  const object = await s3.get(bucket, key);
  if (!object) return undefined;
  const { body } = object;
  const gzipped = body[0] === 0x1f && body[1] === 0x8b;
  return new TextDecoder().decode(gzipped ? gunzipSync(body) : body);
}

/** An object that must exist: a missing one stops the sweep. */
async function requireText(s3: S3Client, bucket: string, key: string) {
  const text = await readText(s3, bucket, key);
  if (text === undefined) throw new SweepRefusedError(`${key} is missing`);
  return text;
}

async function requireJson<S extends z.ZodType>(
  s3: S3Client,
  bucket: string,
  key: string,
  schema: S,
): Promise<z.infer<S>> {
  return schema.parse(JSON.parse(await requireText(s3, bucket, key)));
}

async function listKeys(s3: S3Client, bucket: string, prefix: string) {
  const objects: StoredObject[] = [];
  for await (const { key, size } of s3.list(bucket, prefix))
    objects.push({ key, size });
  return objects;
}

/**
 * The pointers and markers a sweep relies on, as one text: an export, a data
 * build or a pregen job that finished meanwhile (also one started by hand)
 * changes it.
 */
async function liveState(deps: SweepDeps, options: SweepOptions) {
  const { bucket, s3 } = deps;
  const current = await requireJson(
    s3,
    bucket,
    dataKeys.current,
    currentSchema,
  );
  const latest = await requireJson(
    s3,
    bucket,
    'assets/latest.json',
    z.object({ revisionId: z.string() }),
  );
  const markers = await Promise.all(
    [
      `assets/${latest.revisionId}`,
      dataPrefix(current.masterVersion),
      `render/${current.masterVersion}`,
    ].map(async (prefix) => (await readDone(deps, prefix))?.key ?? null),
  );
  if (current.masterVersion !== options.masterVersion)
    throw new SweepRefusedError(
      `the live version is ${current.masterVersion}, not ${options.masterVersion}`,
    );
  if (current.assetRevision !== latest.revisionId)
    throw new SweepRefusedError(
      `the live data uses asset revision ${current.assetRevision ?? 'none'}, but ${latest.revisionId} is the latest`,
    );
  if (markers[2] !== options.renderKey)
    throw new SweepRefusedError('the pregen job of the live data is not done');
  return {
    current,
    fingerprint: stableJson({ current, latest, markers }),
    revisionId: latest.revisionId,
  };
}

/** Everything that still refers to an object. */
async function readReferences(
  deps: SweepDeps,
  live: { masterVersion: string; revisionId: string },
) {
  const { assetsBucket, bucket, s3 } = deps;
  const referenced = new Set<string>(pinnedObjects);
  /** What the live site itself uses: all of it must exist. */
  const required = new Set<string>(pinnedObjects);
  const models = new Set<string>();

  const revisions: string[] = [];
  for (const { key } of await listKeys(s3, assetsBucket, 'lookup/')) {
    if (key === 'lookup/latest.json') continue;
    const lookup = await requireJson(s3, assetsBucket, key, lookupSchema);
    revisions.push(lookup.revisionId);
    const isLive = lookup.revisionId === live.revisionId;
    for (const [name, object] of Object.entries(lookup.files)) {
      referenced.add(object);
      if (isLive) required.add(object);
      if (isModel(name)) models.add(object);
    }
  }
  if (!revisions.includes(live.revisionId))
    throw new SweepRefusedError(
      `the lookup of asset revision ${live.revisionId} is missing`,
    );

  const { versions } = await requireJson(
    s3,
    bucket,
    dataKeys.versions,
    versionsSchema,
  );
  // The live version may be an older one after a rollback.
  const protectedVersions = [
    ...new Set([
      live.masterVersion,
      ...versions
        .slice(0, PROTECTED_VERSIONS)
        .map(({ masterVersion }) => masterVersion),
    ]),
  ];
  for (const version of protectedVersions) {
    const files = await listKeys(s3, bucket, `${dataPrefix(version)}/`);
    if (files.length === 0)
      throw new SweepRefusedError(`data version ${version} has no files`);
    await forEach(files, async ({ key }) => {
      for (const [object] of (await requireText(s3, bucket, key)).matchAll(
        objectPath,
      )) {
        referenced.add(object);
        if (version === live.masterVersion) required.add(object);
      }
    });
  }

  const kept = new Map<string, KeptReason>();
  const replaced = new Set<string>();
  for (const { key } of await listKeys(s3, bucket, 'assets/_changes/')) {
    const changes = await requireJson(s3, bucket, key, changesSchema);
    for (const [object, { name, reason }] of Object.entries(changes.kept)) {
      if (!kept.has(object)) kept.set(object, reason);
      if (isModel(name)) models.add(object);
    }
    for (const object of Object.keys(changes.replaced)) replaced.add(object);
  }

  // A kept model is only useful with its files, which it names by path.
  await forEach([...models], async (model) => {
    const text = await readText(s3, assetsBucket, model);
    for (const [, path] of (text ?? '').matchAll(siblingPath))
      referenced.add(`objects/${path}`);
  });
  return {
    kept,
    protectedVersions,
    referenced,
    replaced,
    required,
    revisions,
  };
}

/** The current link previews, or undefined (with a warning) when they are not known for sure. */
async function readPreviews(
  deps: SweepDeps,
  options: SweepOptions,
  stored: ReadonlySet<string>,
  warn: (message: string) => void,
): Promise<ReadonlySet<string> | undefined> {
  const text = await readText(
    deps.s3,
    deps.bucket,
    renderImagesKey(options.masterVersion),
  );
  if (text === undefined) {
    warn('the pregen job left no list of images; previews are not swept');
    return undefined;
  }
  const { images, key } = renderImagesSchema.parse(JSON.parse(text));
  if (key !== options.renderKey) {
    warn('the list of images is of another pregen job; previews are not swept');
    return undefined;
  }
  const previews = new Set(images.map((image) => `og/${image}.jpg`));
  const missing = [...previews].filter((preview) => !stored.has(preview));
  if (missing.length > 0) {
    warn(`${missing.length} current preview(s) are missing; none are swept`);
    return undefined;
  }
  return previews;
}

function requireStored(
  required: ReadonlySet<string>,
  stored: ReadonlySet<string>,
  when: string,
) {
  const missing = [...required].filter((key) => !stored.has(key));
  if (missing.length > 0)
    throw new SweepRefusedError(
      `${missing.length} object(s) the live site uses are missing ${when}: ${missing.slice(0, 5).join(', ')}`,
    );
}

/**
 * Finds the stored files nothing uses any more, marks those that may go
 * (`planSweep`) and, when told to, deletes the ones marked for 14 days.
 * It only reads tables other steps wrote; a table that is missing, does not
 * parse or does not fit the live version stops it before anything is deleted.
 */
export async function runSweep(
  deps: SweepDeps,
  options: SweepOptions,
): Promise<SweepReport> {
  const { assetsBucket, bucket, s3 } = deps;
  const key = sweepKey(options.renderKey, options);
  return recordRun(
    deps,
    { inputs: { masterVersion: options.masterVersion }, key, step: 'sweep' },
    async (run) => {
      const warn = (message: string) => {
        run.warn(message);
        deps.log('warn', message, { step: 'sweep' });
      };
      const live = await run.stage('live', () => liveState(deps, options));
      const references = await run.stage('references', () =>
        readReferences(deps, {
          masterVersion: live.current.masterVersion,
          revisionId: live.revisionId,
        }),
      );
      const list = async () => [
        ...(await listKeys(s3, assetsBucket, 'objects/')),
        ...(await listKeys(s3, assetsBucket, 'og/')),
      ];
      const objects = await run.stage('list', list);
      const stored = new Set(objects.map((object) => object.key));
      requireStored(references.required, stored, 'before the sweep');
      const previews = await readPreviews(deps, options, stored, warn);
      const marksText = await readText(s3, bucket, SWEEP_MARKS_KEY);
      const plan = planSweep({
        kept: references.kept,
        marks: marksText ? marksSchema.parse(JSON.parse(marksText)).marks : {},
        now: deps.now(),
        objects,
        previews,
        referenced: references.referenced,
        replaced: references.replaced,
      });
      // The bucket with the full list is private, the job's log is at hand.
      for (const [category, keys] of Object.entries(plan.unused))
        deps.log('info', 'unused files', {
          category,
          count: keys.length,
          keys: keys.slice(0, LOGGED_KEYS),
          step: 'sweep',
        });

      const dueObjects = plan.due.filter(({ key }) =>
        key.startsWith('objects/'),
      ).length;
      const refusal =
        dueObjects > options.maxObjects
          ? `${dueObjects} objects are due, more than the ${options.maxObjects} one sweep may delete; check ${SWEEP_LIST_KEY}, then allow it by setting SWEEP_MAX_OBJECTS to at least ${dueObjects}`
          : undefined;
      let deleted: StoredObject[] = [];
      if (options.deletes && plan.due.length > 0) {
        if (refusal) throw new SweepRefusedError(refusal);
        deleted = plan.due;
        await run.stage('delete', async () => {
          const wrong = deleted.find(({ key }) => !deletable.test(key));
          if (wrong)
            throw new SweepRefusedError(`${wrong.key} is not a stored file`);
          const again = await liveState(deps, options);
          if (again.fingerprint !== live.fingerprint)
            throw new SweepRefusedError(
              'the live version changed during the sweep',
            );
          // Written first: a sweep that stops half way is purged too.
          const keys = deleted.map(({ key }) => key);
          for (let start = 0; start < keys.length; start += PURGE_CHUNK)
            await s3.put(
              bucket,
              `${SWEEP_PURGE_PREFIX}${run.record.runId}-${start / PURGE_CHUNK}.json`,
              stableJson({ keys: keys.slice(start, start + PURGE_CHUNK) }),
              { contentType: 'application/json' },
            );
          await forEach(keys, (key) => s3.delete(assetsBucket, key));
        });
        await run.stage('verify', async () => {
          const left = new Set((await list()).map((object) => object.key));
          requireStored(references.required, left, 'after the sweep');
        });
        for (const { key } of deleted) delete plan.marks[key];
      }

      const report: SweepReport = {
        categories: plan.categories,
        deleted: total(deleted),
        deletes: options.deletes,
        due: total(plan.due),
        finishedAt: deps.now().toISOString(),
        nextDueAt: plan.nextDueAt,
        objects: total(objects),
        previewsKnown: previews !== undefined,
        protectedRevisions: references.revisions,
        protectedVersions: references.protectedVersions,
        ...(refusal === undefined ? {} : { refusal }),
      };
      run.summarize({ ...report });
      await run.stage('publish', async () => {
        const json = { contentType: 'application/json' };
        const gzip = { contentType: 'application/gzip' };
        await s3.put(
          bucket,
          SWEEP_LIST_KEY,
          gzipSync(
            stableJson({
              masterVersion: options.masterVersion,
              unused: plan.unused,
            }),
          ),
          gzip,
        );
        await s3.put(bucket, SWEEP_REPORT_KEY, stableJson(report), json);
        await s3.put(
          bucket,
          SWEEP_MARKS_KEY,
          gzipSync(stableJson({ marks: plan.marks })),
          gzip,
        );
        await s3.put(
          bucket,
          SWEEP_DUE_KEY,
          stableJson({ dueAt: plan.nextDueAt }),
          json,
        );
        await writeDone(deps, SWEEP_PREFIX, {
          key,
          runId: run.record.runId,
          schemaVersion: SWEEP_VERSION,
        });
      });
      return report;
    },
  );
}
