import {
  createS3Client,
  loadConfig,
  log,
  s3EnvSchema,
  s3OptionsFromEnv,
  withS3Retry,
} from '@holodori/core';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

import {
  buildFromSqlite,
  type DataBuildDeps,
  type DataBuildOptions,
  type DataBuildResult,
  runDataBuild,
} from './build.ts';
import {
  createMirrorSource,
  DEFAULT_MIRROR_REPOSITORY,
} from './replay/mirror.ts';
import { replayHistory } from './replay/replay.ts';
import { readGachas } from './source/gacha-archive.ts';

/** Environment of `hd data`: Secret `garage-s3` or the Hangar `secrets` share (`jobs/`). */
export const dataEnvSchema = s3EnvSchema.extend({
  /** `owner/name` of the repository `--replay-history` reads the past masters from. */
  HOLODORI_MIRROR_REPOSITORY: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/)
    .default(DEFAULT_MIRROR_REPOSITORY),
  /** The public assets bucket, where the song charts are read from. */
  S3_BUCKET_ASSETS: z.string().min(1).default('assets'),
  S3_BUCKET_PIPELINE: z.string().min(1),
});

export type DataConfig = z.infer<typeof dataEnvSchema>;

export function createDataDeps(config: DataConfig): DataBuildDeps {
  const now = () => new Date();
  const bucket = config.S3_BUCKET_PIPELINE;
  const s3 = withS3Retry(
    { sleep: (ms, signal) => sleep(ms, undefined, signal ? { signal } : {}) },
    createS3Client({ fetch: globalThis.fetch, now }, s3OptionsFromEnv(config)),
  );
  return {
    assetsBucket: config.S3_BUCKET_ASSETS,
    build: buildFromSqlite,
    bucket,
    gachas: () => readGachas({ bucket, s3 }),
    log,
    now,
    s3,
  };
}

const masterVersionSchema = z.string().regex(/^[A-Za-z0-9._-]+$/);

export const dataUsage =
  'Usage: hd data <masterVersion> [--asset-revision <revisionId>] [--gacha-revision <revision>] [--replay-history]';

export type DataArgs = Pick<
  DataBuildOptions,
  'assetRevision' | 'gachaRevision' | 'masterVersion'
> & { replayHistory?: true };

/** Parses `<masterVersion> [--asset-revision <revisionId>] [--gacha-revision <revision>] [--replay-history]`. */
export function parseDataArgs(args: readonly string[]): DataArgs {
  const positionals: string[] = [];
  let assetRevision: string | undefined;
  let gachaRevision: string | undefined;
  let replayHistory = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (arg === '--asset-revision') {
      const value = args[++index];
      if (!value) throw new Error(dataUsage);
      assetRevision = value;
    } else if (arg === '--gacha-revision') {
      const value = args[++index];
      if (!value) throw new Error(dataUsage);
      gachaRevision = value;
    } else if (arg === '--replay-history') replayHistory = true;
    else positionals.push(arg);
  }
  const [masterVersion, ...rest] = positionals;
  if (!masterVersion || rest.length) throw new Error(dataUsage);
  if (!masterVersionSchema.safeParse(masterVersion).success)
    throw new Error(`invalid masterVersion: ${masterVersion}`);
  return {
    ...(assetRevision === undefined ? {} : { assetRevision }),
    ...(gachaRevision === undefined ? {} : { gachaRevision }),
    masterVersion,
    ...(replayHistory ? { replayHistory } : {}),
  };
}

/** Entry point of `hd data <masterVersion>`. */
export async function dataCommand(
  args: readonly string[],
  env: Record<string, string | undefined> = process.env,
): Promise<DataBuildResult> {
  const { replayHistory: replay, ...options } = parseDataArgs(args);
  const config = loadConfig(dataEnvSchema, env);
  const deps = createDataDeps(config);
  if (!replay) return runDataBuild(deps, options);
  const replayed = await replayHistory(
    {
      build: deps.build,
      log: deps.log,
      source: createMirrorSource(
        { fetch: globalThis.fetch },
        config.HOLODORI_MIRROR_REPOSITORY,
      ),
    },
    options.masterVersion,
  );
  return runDataBuild(deps, { ...options, replayed });
}

/**
 * Runs the data build of the data image (`src/main.ts`) and returns the
 * process exit code: 2 for bad arguments, 1 when the build fails.
 */
export async function runDataMain(
  deps: {
    data: typeof dataCommand;
    env: Record<string, string | undefined>;
    log: typeof log;
  },
  args: readonly string[],
): Promise<number> {
  try {
    parseDataArgs(args);
  } catch (error) {
    deps.log('error', 'data: bad arguments', {
      error: (error as Error).message,
    });
    return 2;
  }
  try {
    const result = await deps.data(args, deps.env);
    deps.log('info', 'data finished', {
      key: result.key,
      prefix: result.prefix,
      skipped: result.skipped,
      ...(!result.skipped && {
        assetRevision: result.current.assetRevision,
        cards: result.cards,
        files: result.files,
        runId: result.runId,
      }),
    });
    return 0;
  } catch (error) {
    deps.log('error', 'data failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return 1;
  }
}
