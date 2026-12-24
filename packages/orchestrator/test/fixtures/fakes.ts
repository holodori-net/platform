import { type log, readDone, type S3Client } from '@holodori/core';

import type {
  ArchiveResult,
  MirrorTarget,
  OrchestrateDeps,
} from '../../src/orchestrate.ts';
import type { Probe, ProbeKnown } from '../../src/probe.ts';

import { HangarError, type HangarRun } from '../../src/hangar.ts';
import { createHangarClient } from '../../src/hangar.ts';
import { type JobSettings } from '../../src/spec.ts';

export const project = 'example-project';

export const tag = 'a'.repeat(40);

export const settings: JobSettings = {
  imageTag: tag,
  project,
  s3: {
    bucket: 'pipeline',
    endpoint: 'http://garage.internal:3900',
    region: 'garage',
  },
};

/** A container as `hangar get ct -o json` prints it, with extra fields. */
export function container(
  name: string,
  state: 'running' | 'pulling' | { exitCode: number },
  options: {
    annotations?: Record<string, string>;
    createTime?: string;
    /** When the container reached `state`. */
    since?: string;
  } = {},
): unknown {
  const ready =
    state === 'running'
      ? { reason: 'Running', status: 'CONDITION_STATUS_TRUE', type: 'Ready' }
      : state === 'pulling'
        ? {
            message: 'pulling the image',
            reason: 'Pulling',
            status: 'CONDITION_STATUS_FALSE',
            type: 'Ready',
          }
        : {
            message: `the container exited with code ${state.exitCode}`,
            reason: 'Exited',
            status: 'CONDITION_STATUS_FALSE',
            type: 'Ready',
          };
  return {
    apiVersion: 'compute.hangarlab.cloud/v1alpha1',
    kind: 'Container',
    metadata: {
      annotations: options.annotations,
      createTime: options.createTime ?? '2026-12-14T00:00:00Z',
      name,
      project,
      uid: `uid-${name}`,
    },
    spec: { image: 'example' },
    status: {
      conditions: [
        {
          ...ready,
          lastTransitionTime: options.since ?? '2026-12-14T00:00:00Z',
        },
        {
          reason: 'RunStateRunning',
          status: 'CONDITION_STATUS_FALSE',
          type: 'Stopped',
        },
      ],
      placement: { site: 'x' },
    },
  };
}

/** A disk as `hangar get dk -o json` prints it, with extra fields. */
export function disk(
  name: string,
  options: { annotations?: Record<string, string>; createTime?: string } = {},
): unknown {
  return {
    apiVersion: 'storage.hangarlab.cloud/v1alpha1',
    kind: 'Disk',
    metadata: {
      annotations: options.annotations,
      createTime: options.createTime ?? '2026-12-14T00:00:00Z',
      name,
      project,
    },
    spec: { size: '20Gi' },
  };
}

/** The time the fakes call now: ten minutes after the default timestamps. */
export const now = new Date('2026-12-14T00:10:00Z');

/** The `hangar` CLI over an in-memory project, recording every call. */
export function fakeHangar(
  initial: unknown[] = [],
  initialDisks: unknown[] = [],
) {
  const disks = new Map<string, unknown>(
    initialDisks.map((d) => [
      (d as { metadata: { name: string } }).metadata.name,
      d,
    ]),
  );
  const containers = new Map<string, unknown>(
    initial.map((c) => [
      (c as { metadata: { name: string } }).metadata.name,
      c,
    ]),
  );
  const calls: { args: readonly string[]; stdin: string | undefined }[] = [];
  const applied: unknown[] = [];
  const run: HangarRun = async (args, stdin) => {
    calls.push({ args, stdin });
    if (args[0] !== '-p' || args[1] !== project)
      throw new Error(`unexpected project: ${args.join(' ')}`);
    const rest = args.slice(2).join(' ');
    let match: RegExpExecArray | null;
    if (rest === 'get ct -o json')
      return { stdout: JSON.stringify({ items: [...containers.values()] }) };
    if (rest === 'get dk -o json')
      return { stdout: JSON.stringify({ items: [...disks.values()] }) };
    if ((match = /^delete dk (\S+)$/.exec(rest))) {
      if (!disks.delete(match[1]!))
        throw new HangarError('missing', 3, 'error: not_found\n');
      return { stdout: '' };
    }
    if ((match = /^get ct (\S+) -o json$/.exec(rest))) {
      const found = containers.get(match[1]!);
      if (!found)
        throw new HangarError(
          'hangar get failed',
          3,
          'error: not_found: store: object not found\n',
        );
      return { stdout: JSON.stringify(found) };
    }
    if (rest === 'apply --create-only -f -') {
      const manifest = JSON.parse(stdin ?? '') as {
        metadata: { name: string };
      };
      if (containers.has(manifest.metadata.name))
        throw new HangarError('exists', 1, 'error: already_exists\n');
      applied.push(manifest);
      containers.set(
        manifest.metadata.name,
        container(manifest.metadata.name, 'pulling'),
      );
      return { stdout: '' };
    }
    if ((match = /^delete ct (\S+)$/.exec(rest))) {
      if (!containers.delete(match[1]!))
        throw new HangarError('missing', 3, 'error: not_found\n');
      return { stdout: '' };
    }
    throw new Error(`unexpected hangar call: ${args.join(' ')}`);
  };
  return {
    applied,
    calls,
    client: createHangarClient({ hangar: run }, { project }),
    containers,
    disks,
    run,
  };
}

/** An in-memory S3Client. */
export function memoryS3(objects = new Map<string, string>()): S3Client {
  return {
    async delete(bucket, key) {
      objects.delete(`${bucket}/${key}`);
    },
    async get(bucket, key) {
      const body = objects.get(`${bucket}/${key}`);
      return body === undefined
        ? undefined
        : {
            body: new TextEncoder().encode(body),
            contentType: 'application/json',
            etag: undefined,
          };
    },
    async has(bucket, key) {
      return objects.has(`${bucket}/${key}`);
    },
    async *list(bucket, prefix) {
      for (const [id, body] of [...objects].sort())
        if (id.startsWith(`${bucket}/${prefix}`))
          yield {
            etag: '',
            key: id.slice(bucket.length + 1),
            size: body.length,
          };
    },
    async put(bucket, key, body) {
      objects.set(
        `${bucket}/${key}`,
        typeof body === 'string' ? body : new TextDecoder().decode(body),
      );
    },
  };
}

export const done = (key: string) =>
  JSON.stringify({ key, runId: 'run-1', schemaVersion: 1 });

/** The parts of the tools a test can change: what Google Play, the game API and the catalog answer. */
export interface FakeTools {
  /** The `known` of every probe. */
  probes: ProbeKnown[];
  resolveAppVersion: () => Promise<number>;
  resolveAssetRevision: (versionCode: number) => Promise<string>;
  resolveMasterVersion: (versionCode: number) => Promise<string>;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * `hd probe` as the tools answer it, over `tools` and the store: the keys
 * and jobs of contract, master, assets and the notice import.
 */
export function fakeProbe(
  deps: Pick<OrchestrateDeps, 'bucket' | 's3'>,
  tools: FakeTools,
) {
  const baseUrl = [
    { name: 'HOLODORI_BASE_URL', value: 'https://game.example' },
  ];
  return async (known: ProbeKnown = {}): Promise<Probe> => {
    tools.probes.push(known);
    const versionCode = known.versionCode ?? (await tools.resolveAppVersion());
    const probe: Probe = {
      contract: {
        job: `contract-${versionCode}`,
        key: `${versionCode}@1`,
        prefix: `contract/${versionCode}`,
        spec: {
          args: ['contract', String(versionCode)],
          env: [],
          image: `ghcr.io/holodori-net/holodori-contract:${tag}`,
          resources: { cpu: '4', disk: '16Gi', memory: '8Gi' },
        },
      },
      jobCpus: { 'archive-': 1, 'assets-': 4, 'contract-': 4, 'master-': 4 },
      noticeImport: {
        job: 'archive-import-notices',
        key: 'notices@1',
        prefix: 'archive/import/notices',
        spec: {
          args: ['archive', 'import-notices'],
          env: [],
          image: `ghcr.io/holodori-net/holodori-tools:${tag}`,
          resources: { cpu: '1', disk: '2Gi', memory: '1Gi' },
        },
      },
      versionCode,
    };
    const marker = await readDone(deps, probe.contract.prefix);
    if (marker?.key !== probe.contract.key) return probe;
    try {
      const masterVersion =
        known.masterVersion ?? (await tools.resolveMasterVersion(versionCode));
      probe.master = {
        job: `master-${masterVersion.slice(0, 16).toLowerCase()}`,
        key: `${masterVersion}@${versionCode}@1`,
        masterVersion,
        prefix: `master/${masterVersion}`,
        spec: {
          args: ['master', String(versionCode)],
          env: baseUrl,
          image: `ghcr.io/holodori-net/holodori-tools:${tag}`,
          resources: { cpu: '4', disk: '8Gi', memory: '4Gi' },
        },
      };
    } catch (error) {
      probe.master = { error: messageOf(error) };
    }
    try {
      const revisionId =
        known.assetRevision ?? (await tools.resolveAssetRevision(versionCode));
      probe.assets = {
        job: `assets-${revisionId}-5-rabcd1234`,
        key: `${revisionId}@5@rabcd1234`,
        prefix: `assets/${revisionId}`,
        revisionId,
        spec: {
          args: ['assets', String(versionCode)],
          env: baseUrl,
          image: `ghcr.io/holodori-net/holodori-assets:${tag}`,
          resources: { cpu: '4', disk: '16Gi', memory: '4Gi' },
        },
      };
    } catch (error) {
      probe.assets = { error: messageOf(error) };
    }
    return probe;
  };
}

export function fakeDeps(options: {
  /** What the archive step does; default: nothing to collect yet. */
  archive?: (
    versionCode: number | undefined,
    masterVersion: string | undefined,
  ) => Promise<ArchiveResult>;
  assetRevision?: string;
  containers?: unknown[];
  disks?: unknown[];
  masterVersion?: string;
  /** Whether the one-time notice import is done; default: it is. */
  noticesImported?: boolean;
  now?: Date;
  objects?: Record<string, string>;
  versionCode?: number;
}) {
  const hangar = fakeHangar(options.containers, options.disks);
  const objects = new Map(
    Object.entries({
      ...(options.noticesImported === false
        ? {}
        : { 'pipeline/archive/import/notices/_done.json': done('notices@1') }),
      ...options.objects,
    }),
  );
  const logs: { fields: unknown; level: string; msg: string }[] = [];
  const resolved: number[] = [];
  const tools: FakeTools = {
    probes: [],
    resolveAppVersion: async () => options.versionCode ?? 100,
    resolveAssetRevision: async (versionCode) =>
      options.assetRevision ?? `${versionCode}-7`,
    resolveMasterVersion: async (versionCode) => {
      resolved.push(versionCode);
      return options.masterVersion ?? '0123456789abcdef0123';
    },
  };
  /** Targets passed to `mirror`, which reports each as already published. */
  const mirrored: MirrorTarget[] = [];
  /** The versionCode and master version of each archive step. */
  const archived: [number | undefined, string | undefined][] = [];
  const deps: OrchestrateDeps = {
    archive: async (versionCode, masterVersion) => {
      archived.push([versionCode, masterVersion]);
      return (
        options.archive?.(versionCode, masterVersion) ?? {
          gachaRevision: 'abcdef012345',
          imported: 0,
          newGachaIds: [],
          reason: 'no-credential',
          status: 'skipped',
          written: 0,
        }
      );
    },
    bucket: 'pipeline',
    hangar: hangar.client,
    log: ((level, msg, fields) =>
      logs.push({ fields, level, msg })) as typeof log,
    mirror: async (target) => {
      mirrored.push(target);
      return { skipped: true };
    },
    now: () => options.now ?? now,
    probe: async () => {
      throw new Error('replaced below');
    },
    resolveGachaRevision: async () => 'abcdef012345',
    s3: memoryS3(objects),
  };
  const probe = fakeProbe(deps, tools);
  deps.probe = () => probe();
  return { archived, deps, hangar, logs, mirrored, objects, resolved, tools };
}
