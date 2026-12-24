import { stableJson } from '@holodori/core';
import { currentSchema, dataKeys } from '@holodori/game-data';
import { z } from 'zod';

import type { KubernetesRequest } from './job-logs.ts';

/** What one API instance answered to `POST /internal/reload`. */
export interface ReloadAnswer {
  /** The instance, for messages: its address. */
  instance: string;
  masterVersion: null | string;
}

/** How a new live version reaches the readers (`runRelease`). */
export interface ReleaseDeps {
  /**
   * Drops what the CDN keeps of the answers that follow the live version
   * (they carry the `Cache-Tag` LATEST_CACHE_TAG of `@holodori/core`);
   * undefined when no CDN is configured.
   */
  purge?: () => Promise<void>;
  /** Asks every API instance to load `data/current.json` now. */
  reload(): Promise<ReloadAnswer[]>;
}

/** Records which live version was last released: `data/_released.json`. */
export const RELEASED_KEY = 'data/_released.json';

const releasedSchema = z.object({
  builtAt: z.string(),
  masterVersion: z.string(),
  releasedAt: z.string(),
});

/**
 * - `released`: this pass made the API load the live version and purged the CDN.
 * - `skipped`: that version was already released, or there is no live version.
 */
export interface ReleaseReport {
  /** The instances that were reloaded, when this pass released. */
  instances?: number;
  masterVersion?: string;
  /** Whether the CDN was purged, when this pass released. */
  purged?: boolean;
  status: 'failed' | 'released' | 'skipped';
}

/**
 * Releases the live version once: when `data/current.json` names a build
 * that `data/_released.json` does not record yet (a new data build, or a
 * rollback by hand), every API instance reloads, each must then serve that
 * version, the CDN is purged, and only then is the release recorded. A
 * failure leaves the record alone, so the next pass tries again; the API
 * also picks the version up by itself within its refresh interval.
 */
export async function runRelease(
  deps: {
    bucket: string;
    log: (
      level: 'info' | 'warn',
      message: string,
      fields?: Record<string, unknown>,
    ) => void;
    now: () => Date;
    release: ReleaseDeps;
    s3: {
      get(
        bucket: string,
        key: string,
      ): Promise<undefined | { body: Uint8Array }>;
      put(
        bucket: string,
        key: string,
        body: string,
        options?: { cacheControl?: string; contentType?: string },
      ): Promise<void>;
    };
  },
  report: ReleaseReport,
): Promise<void> {
  const read = async <S extends z.ZodType>(key: string, schema: S) => {
    const object = await deps.s3.get(deps.bucket, key);
    return object
      ? (schema.parse(
          JSON.parse(new TextDecoder().decode(object.body)),
        ) as z.infer<S>)
      : undefined;
  };
  const current = await read(dataKeys.current, currentSchema);
  if (!current) return;
  report.masterVersion = current.masterVersion;
  const released = await read(RELEASED_KEY, releasedSchema);
  if (
    released?.masterVersion === current.masterVersion &&
    released.builtAt === current.builtAt
  )
    return;

  report.status = 'failed';
  const answers = await deps.release.reload();
  if (answers.length === 0)
    throw new Error('release: no API instance is ready to reload');
  const behind = answers.filter(
    (answer) => answer.masterVersion !== current.masterVersion,
  );
  if (behind.length > 0)
    throw new Error(
      `release: ${behind
        .map(
          (answer) =>
            `${answer.instance} serves ${answer.masterVersion ?? 'nothing'}`,
        )
        .join(', ')} instead of ${current.masterVersion}`,
    );
  report.instances = answers.length;
  report.purged = false;
  if (deps.release.purge) {
    await deps.release.purge();
    report.purged = true;
  }
  await deps.s3.put(
    deps.bucket,
    RELEASED_KEY,
    stableJson({
      builtAt: current.builtAt,
      masterVersion: current.masterVersion,
      releasedAt: deps.now().toISOString(),
    }),
    { cacheControl: 'no-cache', contentType: 'application/json' },
  );
  report.status = 'released';
  deps.log('info', 'data version released', {
    instances: answers.length,
    masterVersion: current.masterVersion,
    purged: report.purged,
    step: 'release',
  });
}

const reloadAnswerSchema = z.object({ masterVersion: z.string().nullable() });

const endpointSlicesSchema = z.object({
  items: z
    .array(
      z.object({
        endpoints: z
          .array(
            z.object({
              addresses: z.array(z.string()),
              conditions: z.object({ ready: z.boolean().nullish() }).nullish(),
            }),
          )
          .nullish(),
        ports: z
          .array(z.object({ port: z.number().int().nullish() }))
          .nullish(),
      }),
    )
    .default([]),
});

/**
 * Reloads every ready pod behind the Service `service`, found through its
 * EndpointSlices (the orchestrator's role may list them), since a request to
 * the Service itself would reach only one of them.
 */
export function createApiReload(deps: {
  fetch: typeof globalThis.fetch;
  kubernetes: KubernetesRequest;
  namespace: string;
  service: string;
  timeoutMs?: number;
}): ReleaseDeps['reload'] {
  return async () => {
    const { body, status } = await deps.kubernetes(
      'GET',
      `/apis/discovery.k8s.io/v1/namespaces/${encodeURIComponent(deps.namespace)}/endpointslices?labelSelector=${encodeURIComponent(`kubernetes.io/service-name=${deps.service}`)}`,
    );
    if (status !== 200)
      throw new Error(
        `release: could not list the endpoints of Service ${deps.service} (HTTP ${status})`,
      );
    const targets = new Set<string>();
    for (const slice of endpointSlicesSchema.parse(body).items) {
      const port = slice.ports?.[0]?.port;
      if (!port) continue;
      for (const endpoint of slice.endpoints ?? []) {
        // An endpoint without conditions counts as ready.
        if (endpoint.conditions?.ready === false) continue;
        for (const address of endpoint.addresses)
          targets.add(
            `${address.includes(':') ? `[${address}]` : address}:${port}`,
          );
      }
    }
    return Promise.all(
      [...targets].sort().map(async (instance) => {
        const response = await deps.fetch(
          `http://${instance}/internal/reload`,
          {
            method: 'POST',
            signal: AbortSignal.timeout(deps.timeoutMs ?? 60_000),
          },
        );
        if (!response.ok)
          throw new Error(
            `release: ${instance} answered the reload with HTTP ${response.status}`,
          );
        const { masterVersion } = reloadAnswerSchema.parse(
          await response.json(),
        );
        return { instance, masterVersion };
      }),
    );
  };
}

const purgeAnswerSchema = z.object({
  errors: z
    .array(z.object({ code: z.number().optional(), message: z.string() }))
    .default([]),
  success: z.boolean(),
});

/** One `purge_cache` call of the Cloudflare API; anything but a success throws. */
async function purgeCloudflare(
  deps: { fetch: typeof globalThis.fetch; token: string; zoneId: string },
  what: { files: readonly string[] } | { tags: readonly string[] },
): Promise<void> {
  const response = await deps.fetch(
    `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(deps.zoneId)}/purge_cache`,
    {
      body: JSON.stringify(what),
      headers: {
        authorization: `Bearer ${deps.token}`,
        'content-type': 'application/json',
      },
      method: 'POST',
      signal: AbortSignal.timeout(30_000),
    },
  );
  let answer: unknown;
  try {
    answer = await response.json();
  } catch {
    answer = undefined;
  }
  const parsed = purgeAnswerSchema.safeParse(answer);
  if (!response.ok || !parsed.success || !parsed.data.success)
    throw new Error(
      `the Cloudflare purge failed (HTTP ${response.status}${
        parsed.success && parsed.data.errors.length > 0
          ? `: ${parsed.data.errors.map((error) => error.message).join('; ')}`
          : ''
      })`,
    );
}

/** Purges the zone's cache by tag through the Cloudflare API. */
export function createCloudflarePurge(deps: {
  fetch: typeof globalThis.fetch;
  tags: readonly string[];
  token: string;
  zoneId: string;
}): () => Promise<void> {
  return async () => {
    try {
      await purgeCloudflare(deps, { tags: deps.tags });
    } catch (error) {
      throw new Error(`release: ${(error as Error).message}`, {
        cause: error,
      });
    }
  };
}

/** URLs one purge call may name on every Cloudflare plan. */
const PURGE_URLS = 30;

/** Purges object keys of the assets bucket, as URLs under `base`. */
export function createCloudflareObjectPurge(deps: {
  base: string;
  fetch: typeof globalThis.fetch;
  token: string;
  zoneId: string;
}): (keys: readonly string[]) => Promise<void> {
  const base = deps.base.replace(/\/+$/, '');
  return async (keys) => {
    for (let start = 0; start < keys.length; start += PURGE_URLS)
      await purgeCloudflare(deps, {
        files: keys
          .slice(start, start + PURGE_URLS)
          .map((key) => `${base}/${key}`),
      });
  };
}
