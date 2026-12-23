import type { log, S3Client } from '@holodori/core';

import {
  type Current,
  currentSchema,
  dataKeys,
  type Meta,
  metaSchema,
  payloadEnvelopeSchema,
  type Versions,
  versionsSchema,
} from '@holodori/game-data';
import { z } from 'zod';

export interface StoreDeps {
  /** The pipeline bucket holding `data/`. */
  bucket: string;
  log: typeof log;
  s3: S3Client;
}

/** One loaded version: its meta and the payload files read so far. */
interface Version {
  files: Map<string, Promise<Record<string, unknown> | undefined>>;
  meta: Meta;
}

export interface DataStore {
  /** The live version, or undefined before the first successful load. */
  current(): Current | undefined;
  /**
   * A payload file of `masterVersion` without its envelope, or undefined when
   * the version or the file does not exist.
   */
  file(
    masterVersion: string,
    key: string,
  ): Promise<Record<string, unknown> | undefined>;
  /** When the live version was last loaded. */
  loadedAt(): Date | undefined;
  /** The meta of `masterVersion`, or undefined when it was never built. */
  meta(masterVersion: string): Promise<Meta | undefined>;
  /** Reads `data/current.json` again; returns whether the live version changed. */
  refresh(): Promise<boolean>;
  versions(): Promise<Versions>;
}

/** Versions kept in memory besides the live one (old `mv` links). */
const KEPT_VERSIONS = 3;

const masterVersionSchema = z.string().regex(/^[A-Za-z0-9._-]+$/);

export function createDataStore(
  deps: StoreDeps,
  options: { now: () => Date },
): DataStore {
  let current: Current | undefined;
  let loadedAt: Date | undefined;
  const versions = new Map<string, Promise<undefined | Version>>();

  const readJson = async <T>(
    key: string,
    schema: z.ZodType<T>,
  ): Promise<T | undefined> => {
    const object = await deps.s3.get(deps.bucket, key);
    if (!object) return undefined;
    return schema.parse(JSON.parse(new TextDecoder().decode(object.body)));
  };

  const loadVersion = (masterVersion: string) => {
    let version = versions.get(masterVersion);
    if (!version) {
      version = readJson(dataKeys.meta(masterVersion), metaSchema).then(
        (meta) => (meta ? { files: new Map(), meta } : undefined),
      );
      // A failed read is not cached, so the next request tries again.
      version.catch(() => versions.delete(masterVersion));
      versions.set(masterVersion, version);
      // Oldest first: evict beyond the kept versions, never the live one.
      for (const key of versions.keys()) {
        if (versions.size <= KEPT_VERSIONS + 1) break;
        if (key !== current?.masterVersion && key !== masterVersion)
          versions.delete(key);
      }
    }
    return version;
  };

  return {
    current: () => current,
    async file(masterVersion, key) {
      if (!masterVersionSchema.safeParse(masterVersion).success)
        return undefined;
      const version = await loadVersion(masterVersion);
      if (!version) return undefined;
      let file = version.files.get(key);
      if (!file) {
        file = readJson(key, payloadEnvelopeSchema).then((body) => {
          if (!body) return undefined;
          const payload: Record<string, unknown> = { ...body };
          delete payload.masterVersion;
          delete payload.schemaVersion;
          return payload;
        });
        version.files.set(key, file);
        // Only files that exist stay: the keys come from requests, so the ids
        // that name nothing have no end. A failed read is tried again too.
        file.then(
          (body) => body ?? version.files.delete(key),
          () => version.files.delete(key),
        );
      }
      return file;
    },
    loadedAt: () => loadedAt,
    async meta(masterVersion) {
      if (!masterVersionSchema.safeParse(masterVersion).success)
        return undefined;
      return (await loadVersion(masterVersion))?.meta;
    },
    async refresh() {
      const next = await readJson(dataKeys.current, currentSchema);
      loadedAt = options.now();
      if (!next) return false;
      const changed =
        next.masterVersion !== current?.masterVersion ||
        next.assetRevision !== current?.assetRevision ||
        next.builtAt !== current?.builtAt;
      if (changed) {
        // A rebuild of the same version replaces its files.
        versions.delete(next.masterVersion);
        await loadVersion(next.masterVersion);
        current = next;
        deps.log('info', 'data version loaded', {
          assetRevision: next.assetRevision,
          masterVersion: next.masterVersion,
        });
      }
      return changed;
    },
    async versions() {
      return (
        (await readJson(dataKeys.versions, versionsSchema)) ?? {
          schemaVersion: 1,
          versions: [],
        }
      );
    },
  };
}
