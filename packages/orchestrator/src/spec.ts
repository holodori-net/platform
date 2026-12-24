import {
  DATA_SCHEMA_VERSION,
  DEFAULT_SWEEP_MAX_OBJECTS,
  type SweepMode,
} from '@holodori/game-data';
import { rendererVersion, renderJob } from '@holodori/og/job';
import { createHash } from 'node:crypto';

import type { ContainerManifest } from './hangar.ts';
import type { JobSpec as ProbeJobSpec } from './probe.ts';

/**
 * How a job container runs: what the tools describe, and for this package's
 * own steps also a command and the tailnet.
 */
export interface JobSpec extends ProbeJobSpec {
  command?: string[];
  /** Joins the tailnet as the container's name, with the key in this Hangar Secret. */
  tailscale?: { authSecret: string };
}

/** Settings shared by every job container; none of them is a secret. */
export interface JobSettings {
  /** Tag of this package's job images (data, render): the commit the orchestrator itself runs. */
  imageTag: string;
  /**
   * CPUs the job containers that have not exited may use in all; default
   * DEFAULT_JOB_CPUS.
   */
  jobCpus?: number;
  project: string;
  /** The pregen step; none when undefined. */
  render?: {
    /** The API as the job reaches it over the tailnet, such as `http://host:8080/api/v1`. */
    apiBase: string;
    /** Hangar Secret with the (ephemeral) tailnet auth key the job joins with. */
    tailnetSecret: string;
  };
  s3: {
    bucket: string;
    /** The endpoint on Hangar's project network, not the public one. */
    endpoint: string;
    region: string;
  };
  /** How the sweep runs; it only marks and lists when undefined. */
  sweep?: SweepMode;
  /**
   * CPUs of the tools' job containers by name prefix, from the probe of the
   * pass; jobs of an unknown kind count as 1.
   */
  toolCpus?: Readonly<Record<string, number>>;
}

/** The steps a job container runs; the tools describe contract, master, assets and archive. */
export type JobKind =
  'archive' | 'assets' | 'contract' | 'data' | 'master' | 'render' | 'sweep';

/**
 * The image the orchestrator itself runs (`packages/orchestrator/Dockerfile`),
 * which has the Hangar CLI and the tools' `hd`; the log followers run it too.
 */
export const ORCHESTRATOR_IMAGE = 'ghcr.io/holodori-net/holodori-orchestrator';

/** The image of the data build and the sweep (`packages/game-data/Dockerfile`). */
export const DATA_IMAGE = 'ghcr.io/holodori-net/holodori-data';

/** CPUs of the job containers of this package's own steps, by name prefix. */
const ownJobCpus: Record<string, number> = {
  'data-': 1,
  'render-': Number(renderJob.resources.cpu),
  'sweep-': 1,
};

/**
 * CPUs the jobs may use at once: the 18 the project may allocate less the
 * 9 of the containers that always run.
 */
export const DEFAULT_JOB_CPUS = 9;

/**
 * CPUs of the job container `name`, by its prefix: this package's own steps
 * and those `toolCpus` (from the tools' probe) names; 1 for an unknown kind.
 */
export function jobCpus(
  name: string,
  toolCpus: Readonly<Record<string, number>> = {},
): number {
  const table = { ...toolCpus, ...ownJobCpus };
  const prefix = Object.keys(table).find((prefix) => name.startsWith(prefix));
  return prefix === undefined ? 1 : table[prefix]!;
}

/**
 * The first 16 hex digits of the master version; a version that does not
 * start with 16 hex digits uses its sha256 instead, so names built from it
 * are always valid DNS-1123 labels.
 */
function masterLabel(masterVersion: string): string {
  const hex = /^[0-9a-f]{16}/i.exec(masterVersion)?.[0];
  const id =
    hex ??
    createHash('sha256').update(masterVersion).digest('hex').slice(0, 16);
  return id.toLowerCase();
}

/**
 * `data-`, the first 16 hex digits of the master version, the asset revision
 * (or the key of the asset step, which also names the export rules), the data
 * format and the revision of the gacha list (when it is known), so each build
 * key has its own container: a container left from another key, such as an
 * earlier format of the same version, never stands in the way of a new build.
 */
export function dataJobName(
  masterVersion: string,
  assetRevision: null | string,
  gachaRevision?: string,
): string {
  const label = (value: string, length: number) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .slice(0, length);
  const gachas =
    gachaRevision === undefined ? '' : `-g${label(gachaRevision, 8)}`;
  return `data-${masterLabel(masterVersion)}-${label(assetRevision ?? 'none', 27)}-f${DATA_SCHEMA_VERSION}${gachas}`;
}

/**
 * `render-`, the first 16 hex digits of the master version, 8 hex digits of
 * the data build's key and the renderer version: a new data build or a new
 * renderer gets a container of its own.
 */
export function renderJobName(masterVersion: string, dataKey: string): string {
  const build = createHash('sha256').update(dataKey).digest('hex').slice(0, 8);
  const renderer = rendererVersion.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  return `render-${masterLabel(masterVersion)}-${build}-r${renderer}`;
}

/** The sweep's settings, with the defaults. */
export const sweepMode = (settings: JobSettings): SweepMode =>
  settings.sweep ?? { deletes: false, maxObjects: DEFAULT_SWEEP_MAX_OBJECTS };

/**
 * `sweep-`, the first 16 hex digits of the master version and 8 hex digits
 * of the sweep's key, which names the pregen job it follows and how it runs:
 * other settings get a container of their own.
 */
export const sweepJobName = (masterVersion: string, key: string): string =>
  `sweep-${masterLabel(masterVersion)}-${createHash('sha256').update(key).digest('hex').slice(0, 8)}`;

/** The sweep after a pregen job (`sweep` of the data image). */
export function sweepJobSpec(
  settings: JobSettings,
  build: { masterVersion: string; renderKey: string },
): JobSpec {
  const mode = sweepMode(settings);
  return {
    args: [
      'sweep',
      '--master',
      build.masterVersion,
      '--render-key',
      build.renderKey,
      '--max-objects',
      String(mode.maxObjects),
      ...(mode.deletes ? ['--delete'] : []),
    ],
    env: [],
    image: `${DATA_IMAGE}:${settings.imageTag}`,
    // The lookups of the kept revisions are about 20 MB of JSON each.
    resources: { cpu: '1', disk: '2Gi', memory: '2Gi' },
  };
}

/** The data build of a master version (`hd data` of `@holodori/game-data`). */
export function dataJobSpec(
  settings: JobSettings,
  build: {
    assetRevision: string;
    gachaRevision: string | undefined;
    masterVersion: string;
  },
): JobSpec {
  return {
    args: [
      build.masterVersion,
      '--asset-revision',
      build.assetRevision,
      ...(build.gachaRevision === undefined
        ? []
        : ['--gacha-revision', build.gachaRevision]),
    ],
    env: [],
    image: `${DATA_IMAGE}:${settings.imageTag}`,
    // master.sqlite (about 100 MB) on disk; the build peaks near 400 MB.
    resources: { cpu: '1', disk: '2Gi', memory: '1Gi' },
  };
}

/**
 * The pregen job of a data build (`render pregen`), which reads the API over
 * the tailnet; undefined while the step is off.
 */
export function renderJobSpec(
  settings: JobSettings,
  build: { key: string; masterVersion: string },
): JobSpec | undefined {
  const { render } = settings;
  if (!render) return undefined;
  return {
    args: ['pregen', '--master', build.masterVersion, '--key', build.key],
    // The render image starts the service; the job runs its CLI, which
    // reads the S3 keys from /secrets/env.
    command: [
      'node',
      '--env-file-if-exists=/secrets/env',
      '--conditions=production',
      'dist/cli.js',
    ],
    env: [
      { name: 'RENDER_API_BASE', value: render.apiBase },
      { name: 'RENDER_CONCURRENCY', value: String(renderJob.concurrency) },
    ],
    image: `${renderJob.image}:${settings.imageTag}`,
    resources: { ...renderJob.resources },
    tailscale: { authSecret: render.tailnetSecret },
  };
}

/**
 * The one-shot container `name` that runs `spec` on Hangar, mirroring the
 * templates in the GitOps repository. Every job gets the S3 settings; its
 * credentials come from the `jobs` directory of the `secrets` share, mounted
 * at /secrets, never from the spec.
 */
export function jobManifest(
  settings: JobSettings,
  job: { name: string; spec: JobSpec },
): ContainerManifest {
  const { spec } = job;
  return {
    apiVersion: 'compute.hangarlab.cloud/v1alpha1',
    kind: 'Container',
    metadata: { name: job.name, project: settings.project },
    spec: {
      args: [...spec.args],
      ...(spec.command && { command: [...spec.command] }),
      env: [
        { name: 'S3_ENDPOINT', value: settings.s3.endpoint },
        { name: 'S3_REGION', value: settings.s3.region },
        { name: 'S3_BUCKET_PIPELINE', value: settings.s3.bucket },
        ...spec.env,
      ],
      image: spec.image,
      resources: spec.resources,
      restartPolicy: 'RESTART_POLICY_NEVER',
      ...(spec.tailscale && {
        tailscale: {
          authSecret: spec.tailscale.authSecret,
          hostname: job.name,
        },
      }),
      volumes: [
        {
          readOnly: true,
          source: 'secrets',
          sourceKind: 'FileShare',
          target: '/secrets',
          type: 'volume',
          volume: { subpath: 'jobs' },
        },
      ],
    },
  };
}
