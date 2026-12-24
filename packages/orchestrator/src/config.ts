import { s3EnvSchema } from '@holodori/core';
import { DEFAULT_SWEEP_MAX_OBJECTS } from '@holodori/game-data';
import { z } from 'zod';

/**
 * Environment of `orchestrator orchestrate`. HANGAR_TOKEN, CLOUDFLARE_API_TOKEN and
 * the S3 keys are secrets: they are never logged and never go into a
 * container spec. The tools it runs (`hd probe`, `hd archive collect`,
 * `hd mirror`) read their own variables from the same environment, less
 * HANGAR_TOKEN and CLOUDFLARE_API_TOKEN.
 */
export const orchestratorEnvSchema = s3EnvSchema.extend({
  S3_BUCKET_PIPELINE: z.string().min(1),
  /**
   * The tools' `hd` CLI, a script run with `node --conditions=production`;
   * the orchestrator image sets it to the `hd` of the contract image it is
   * built on.
   */
  TOOLS_CLI: z.string().min(1),
  /** How long one command of the tools may take. */
  TOOLS_TIMEOUT_SECONDS: z.coerce.number().int().min(1).default(300),
  /**
   * How long one run keeps following running jobs, starting the next pass as
   * soon as one exits; keep it so that it plus one pass stays below the
   * CronJob's activeDeadlineSeconds (590). 0 runs one pass.
   */
  ORCHESTRATE_FOLLOW_SECONDS: z.coerce.number().int().min(0).default(420),
  /**
   * CPUs the Hangar job containers may use at once: the 18 the project may
   * allocate less the 9 of the containers that always run.
   */
  ORCHESTRATE_JOB_CPUS: z.coerce.number().int().min(1).default(9),
  /** How often a followed job's container is checked. */
  ORCHESTRATE_POLL_SECONDS: z.coerce.number().int().min(1).default(15),
  /** Hangar API endpoint the `hangar` CLI talks to. */
  HANGAR_ENDPOINT: z
    .url({ protocol: /^https$/ })
    .default('https://api.hangarlab.cloud'),
  /** Hangar project the jobs run in (deployment config). */
  HANGAR_PROJECT: z.string().regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/),
  /** S3 endpoint as the jobs reach it on Hangar's project network (deployment config). */
  HANGAR_S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
  /** Hangar service token, limited to the holodori project. */
  HANGAR_TOKEN: z.string().min(1),
  /**
   * Where the output of the Hangar job containers goes besides Hangar:
   * `kubernetes` starts a follower Job per job container in the pod's own
   * namespace (see job-logs.ts); `off` (the default) starts none.
   */
  JOB_LOGS: z.enum(['kubernetes', 'off']).default('off'),
  /** CronJob the follower Jobs are listed under; none when unset. */
  JOB_LOGS_OWNER: z
    .string()
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/)
    .optional(),
  /** Secret holding the Hangar token (key HANGAR_TOKEN) the followers use. */
  JOB_LOGS_TOKEN_SECRET: z
    .string()
    .regex(/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/)
    .default('hangar'),
  /**
   * The Service of the API in the pod's own namespace: after a data release
   * every pod behind it is told to reload (`release.ts`). The release step is
   * off while it is unset.
   */
  API_RELOAD_SERVICE: z
    .string()
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/)
    .optional(),
  /**
   * A Cloudflare API token with Cache Purge on the site's zone (secret). With
   * CLOUDFLARE_ZONE_ID, a release purges what carries the latest-version
   * cache tag; without either, a release purges nothing.
   */
  CLOUDFLARE_API_TOKEN: z.string().min(1).optional(),
  /** The Cloudflare zone of the site (deployment config). */
  CLOUDFLARE_ZONE_ID: z
    .string()
    .regex(/^[0-9a-f]{32}$/)
    .optional(),
  /**
   * The public address of the assets bucket (deployment config), such as
   * `https://assets.example.com`. Deleting needs it, and the Cloudflare
   * token and zone, to purge deleted files from the CDN.
   */
  ASSETS_PUBLIC_BASE: z.url({ protocol: /^https$/ }).optional(),
  /**
   * The API as the pregen job reaches it over the tailnet (deployment
   * config); the pregen step is off while it is unset.
   */
  RENDER_API_BASE: z.url({ protocol: /^https?$/ }).optional(),
  /** Hangar Secret with the ephemeral tailnet auth key of the pregen job. */
  RENDER_TAILNET_SECRET: z
    .string()
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/)
    .default('render-job-tailnet'),
  /**
   * Whether the sweep deletes the files it marked 14 days ago; `off` (the
   * default) only marks and lists them.
   */
  SWEEP_DELETE: z.enum(['off', 'on']).default('off'),
  /**
   * How many files under `objects/` one sweep may delete; one that would
   * delete more deletes nothing and fails. Raise it to allow a large sweep.
   */
  SWEEP_MAX_OBJECTS: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_SWEEP_MAX_OBJECTS),
  /** Image tag (the commit) of the job images; the same tag the orchestrator runs with. */
  IMAGE_TAG: z.string().regex(/^[0-9a-f]{40}$/),
});

export type OrchestratorEnv = z.infer<typeof orchestratorEnvSchema>;
