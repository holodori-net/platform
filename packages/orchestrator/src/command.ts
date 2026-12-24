import {
  createS3Client,
  LATEST_CACHE_TAG,
  loadConfig,
  log,
  s3OptionsFromEnv,
  withS3Retry,
} from '@holodori/core';
import { readGachaRevision } from '@holodori/game-data';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

import { type OrchestratorEnv, orchestratorEnvSchema } from './config.ts';
import { orchestrateFollowing } from './follow.ts';
import { createHangarClient, HangarError, type HangarRun } from './hangar.ts';
import {
  createJobLogs,
  createKubernetesRequest,
  type JobLogs,
  podNamespace,
} from './job-logs.ts';
import {
  type ArchiveResult,
  ArchiveStaleError,
  type MirrorTarget,
  type OrchestrateDeps,
  type OrchestrateSummary,
} from './orchestrate.ts';
import { cachedProbe, probeArgs, probeSchema } from './probe.ts';
import {
  createApiReload,
  createCloudflareObjectPurge,
  createCloudflarePurge,
  type ReleaseDeps,
} from './release.ts';
import { type JobSettings, ORCHESTRATOR_IMAGE } from './spec.ts';
import { createToolRun, type RunTool, ToolError } from './tools.ts';

const HANGAR_TIMEOUT_MS = 120_000;

function exec(
  command: string,
  args: readonly string[],
  env: Record<string, string>,
  stdin: string | undefined,
): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: HANGAR_TIMEOUT_MS,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
    child.on('error', (error) =>
      reject(
        (error as NodeJS.ErrnoException).code === 'ENOENT'
          ? new Error(`required tool is unavailable: ${command}`)
          : error,
      ),
    );
    child.on('close', (code, signal) => {
      if (code === 0) return resolve({ stdout });
      const how = signal
        ? `was killed by ${signal}`
        : `exited with code ${code}`;
      reject(
        new HangarError(
          `hangar ${args.join(' ')} ${how}: ${stderr.trim()}`,
          code ?? undefined,
          stderr,
        ),
      );
    });
    child.stdin.end(stdin ?? '');
  });
}

/**
 * Runs the `hangar` CLI with a context of its own (in a temporary
 * HANGAR_CONFIG) pointing at `endpoint`. The service token travels only in
 * the child's HANGAR_TOKEN; the child gets no other variables of this process.
 */
export function createHangarRun(options: {
  /** The CLI; default `hangar` from PATH. */
  command?: string;
  endpoint: string;
  token: string;
}): HangarRun {
  const command = options.command ?? 'hangar';
  let ready: Promise<Record<string, string>> | undefined;
  const setup = async () => {
    const home = await mkdtemp(join(tmpdir(), 'holodori-hangar-'));
    const env = {
      HANGAR_CONFIG: join(home, 'config.yaml'),
      HANGAR_TOKEN: options.token,
      HOME: home,
      PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    };
    await exec(
      command,
      [
        'config',
        'set-context',
        'orchestrator',
        '--endpoint',
        options.endpoint,
        '--use',
      ],
      env,
      undefined,
    );
    return env;
  };
  return async (args, stdin) => {
    ready ??= setup();
    return exec(command, args, await ready, stdin);
  };
}

/** Settings of the job containers, from the orchestrator's configuration. */
export function jobSettings(config: OrchestratorEnv): JobSettings {
  return {
    imageTag: config.IMAGE_TAG,
    jobCpus: config.ORCHESTRATE_JOB_CPUS,
    project: config.HANGAR_PROJECT,
    sweep: {
      deletes: config.SWEEP_DELETE === 'on',
      maxObjects: config.SWEEP_MAX_OBJECTS,
    },
    ...(config.RENDER_API_BASE && {
      render: {
        apiBase: config.RENDER_API_BASE,
        tailnetSecret: config.RENDER_TAILNET_SECRET,
      },
    }),
    s3: {
      bucket: config.S3_BUCKET_PIPELINE,
      endpoint: config.HANGAR_S3_ENDPOINT,
      region: config.S3_REGION,
    },
  };
}

const archiveResultSchema = z.object({
  collectedAt: z.string().optional(),
  gachaRevision: z.string(),
  imported: z.number(),
  lastError: z.string().optional(),
  masterVersions: z
    .object({ archive: z.string(), pipeline: z.string() })
    .optional(),
  newGachaIds: z.array(z.string()),
  parts: z
    .record(
      z.string(),
      z.object({
        deferred: z.number().optional(),
        error: z.string().optional(),
        reason: z.string().optional(),
        status: z.string(),
        written: z.number().optional(),
      }),
    )
    .optional(),
  reason: z.string().optional(),
  stale: z.string().optional(),
  status: z.enum(['collected', 'skipped']),
  written: z.number(),
});

const mirrorResultSchema = z.object({ skipped: z.boolean() }).loose();

/** The `hd mirror` arguments of a target. */
export function mirrorArgs(target: MirrorTarget): string[] {
  switch (target.kind) {
    case 'archive':
      return ['mirror', 'archive'];
    case 'contract':
      return ['mirror', 'contract', String(target.versionCode)];
    case 'master':
      return ['mirror', 'master', target.masterVersion];
  }
}

/**
 * The steps that need the game, Google Play or GitHub, run by the tools'
 * CLI: the probe (at most one success per version and run), the archive step
 * and publishing.
 */
export function toolDeps(
  run: RunTool,
): Pick<OrchestrateDeps, 'archive' | 'mirror' | 'probe'> {
  return {
    archive: async (versionCode, masterVersion) => {
      try {
        // JSON has no undefined values, so the optional fields are absent
        // rather than undefined, as ArchiveResult has them.
        const result = archiveResultSchema.parse(
          await run([
            'archive',
            'collect',
            ...(versionCode === undefined
              ? []
              : ['--version-code', String(versionCode)]),
            ...(masterVersion === undefined
              ? []
              : ['--master-version', masterVersion]),
          ]),
        ) as ArchiveResult;
        return result;
      } catch (error) {
        if (
          error instanceof ToolError &&
          error.errorName === 'ArchiveStaleError'
        )
          throw new ArchiveStaleError(error.message);
        throw error;
      }
    },
    mirror: async (target) =>
      mirrorResultSchema.parse(await run(mirrorArgs(target))),
    probe: cachedProbe(async (known) =>
      probeSchema.parse(await run(probeArgs(known))),
    ),
  };
}

/** Real dependencies: the tools' CLI, S3 (Garage) and the `hangar` CLI. */
export function createOrchestratorDeps(
  config: OrchestratorEnv,
  env: Record<string, string | undefined>,
): OrchestrateDeps {
  const now = () => new Date();
  // The public endpoint, with retries on throttling and server errors.
  const s3 = withS3Retry(
    { sleep: (ms, signal) => sleep(ms, undefined, signal ? { signal } : {}) },
    createS3Client({ fetch: globalThis.fetch, now }, s3OptionsFromEnv(config)),
  );
  return {
    ...toolDeps(
      createToolRun({
        command: [
          process.execPath,
          '--conditions=production',
          config.TOOLS_CLI,
        ],
        env,
        timeoutMs: config.TOOLS_TIMEOUT_SECONDS * 1000,
      }),
    ),
    bucket: config.S3_BUCKET_PIPELINE,
    hangar: createHangarClient(
      {
        hangar: createHangarRun({
          endpoint: config.HANGAR_ENDPOINT,
          token: config.HANGAR_TOKEN,
        }),
      },
      { project: config.HANGAR_PROJECT },
    ),
    log,
    now,
    ...(config.ASSETS_PUBLIC_BASE &&
      config.CLOUDFLARE_API_TOKEN &&
      config.CLOUDFLARE_ZONE_ID && {
        purgeObjects: createCloudflareObjectPurge({
          base: config.ASSETS_PUBLIC_BASE,
          fetch: globalThis.fetch,
          token: config.CLOUDFLARE_API_TOKEN,
          zoneId: config.CLOUDFLARE_ZONE_ID,
        }),
      }),
    resolveGachaRevision: () =>
      readGachaRevision({ bucket: config.S3_BUCKET_PIPELINE, s3 }),
    s3,
  };
}

/**
 * Log followers in the pod's own namespace (`JOB_LOGS=kubernetes`), running
 * the image of the orchestrator itself; undefined when they are off.
 */
export async function createJobLogsFromConfig(
  config: OrchestratorEnv,
): Promise<JobLogs | undefined> {
  if (config.JOB_LOGS === 'off') return undefined;
  return createJobLogs(
    { request: createKubernetesRequest() },
    {
      endpoint: config.HANGAR_ENDPOINT,
      image: `${ORCHESTRATOR_IMAGE}:${config.IMAGE_TAG}`,
      namespace: await podNamespace(),
      ownerCronJob: config.JOB_LOGS_OWNER,
      project: config.HANGAR_PROJECT,
      tokenSecret: config.JOB_LOGS_TOKEN_SECRET,
    },
  );
}

/**
 * The release step (`API_RELOAD_SERVICE`): reloads the API pods in the pod's
 * own namespace, and purges Cloudflare when its token and zone are set;
 * undefined when the step is off.
 */
export async function createReleaseFromConfig(
  config: OrchestratorEnv,
): Promise<ReleaseDeps | undefined> {
  if (config.API_RELOAD_SERVICE === undefined) return undefined;
  const reload = createApiReload({
    fetch: globalThis.fetch,
    kubernetes: createKubernetesRequest(),
    namespace: await podNamespace(),
    service: config.API_RELOAD_SERVICE,
  });
  if (!config.CLOUDFLARE_API_TOKEN || !config.CLOUDFLARE_ZONE_ID) {
    log('warn', 'the release step purges no CDN cache', { step: 'release' });
    return { reload };
  }
  return {
    purge: createCloudflarePurge({
      fetch: globalThis.fetch,
      tags: [LATEST_CACHE_TAG],
      token: config.CLOUDFLARE_API_TOKEN,
      zoneId: config.CLOUDFLARE_ZONE_ID,
    }),
    reload,
  };
}

/**
 * Entry point of `orchestrator orchestrate`, configured from the environment: a pass,
 * followed by more passes as soon as running jobs exit, for at most
 * ORCHESTRATE_FOLLOW_SECONDS.
 */
export async function orchestrateCommand(
  env: Record<string, string | undefined> = process.env,
): Promise<OrchestrateSummary> {
  const config = loadConfig(orchestratorEnvSchema, env);
  const deps = createOrchestratorDeps(config, env);
  const jobLogs = await createJobLogsFromConfig(config);
  const release = await createReleaseFromConfig(config);
  return orchestrateFollowing(
    {
      ...deps,
      ...(jobLogs && { jobLogs }),
      ...(release && { release }),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
    jobSettings(config),
    {
      followMs: config.ORCHESTRATE_FOLLOW_SECONDS * 1000,
      pollMs: config.ORCHESTRATE_POLL_SECONDS * 1000,
    },
  );
}
