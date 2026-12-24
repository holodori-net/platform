import {
  createS3Client,
  loadConfig,
  log,
  s3EnvSchema,
  s3OptionsFromEnv,
  withS3Retry,
} from '@holodori/core';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { z } from 'zod';

import { DEFAULT_SWEEP_MAX_OBJECTS } from './keys.ts';
import { runSweep, type SweepOptions, type SweepReport } from './sweep.ts';

export const sweepUsage =
  'Usage: sweep --master <masterVersion> --render-key <key> [--delete] [--max-objects <n>]';

/**
 * A sweep takes a few minutes. It ends itself well before the orchestrator
 * stops waiting for it (`SWEEP_BLOCK_MS`), so it never deletes beside
 * another job.
 */
export const SWEEP_TIMEOUT_MS = 15 * 60 * 1000;

const sweepEnvSchema = s3EnvSchema.extend({
  S3_BUCKET_ASSETS: z.string().min(1).default('assets'),
  S3_BUCKET_PIPELINE: z.string().min(1),
});

export function parseSweepArgs(args: readonly string[]): SweepOptions {
  const { values } = parseArgs({
    args: [...args],
    options: {
      delete: { default: false, type: 'boolean' },
      master: { type: 'string' },
      'max-objects': { type: 'string' },
      'render-key': { type: 'string' },
    },
  });
  const maxObjects = Number(values['max-objects'] ?? DEFAULT_SWEEP_MAX_OBJECTS);
  if (
    !values.master ||
    !values['render-key'] ||
    !Number.isSafeInteger(maxObjects) ||
    maxObjects < 1
  )
    throw new Error(sweepUsage);
  return {
    deletes: values.delete,
    masterVersion: values.master,
    maxObjects,
    renderKey: values['render-key'],
  };
}

export async function sweepCommand(
  options: SweepOptions,
  env: Record<string, string | undefined> = process.env,
): Promise<SweepReport> {
  const config = loadConfig(sweepEnvSchema, env);
  const now = () => new Date();
  return runSweep(
    {
      assetsBucket: config.S3_BUCKET_ASSETS,
      bucket: config.S3_BUCKET_PIPELINE,
      log,
      now,
      s3: withS3Retry(
        {
          sleep: (ms, signal) => sleep(ms, undefined, signal ? { signal } : {}),
        },
        createS3Client(
          { fetch: globalThis.fetch, now },
          s3OptionsFromEnv(config),
        ),
      ),
    },
    options,
  );
}

/** Runs `sweep …` of the data image and returns the process exit code. */
export async function runSweepMain(
  deps: {
    env: Record<string, string | undefined>;
    log: typeof log;
    sweep: typeof sweepCommand;
  },
  args: readonly string[],
): Promise<number> {
  let options: SweepOptions;
  try {
    options = parseSweepArgs(args);
  } catch (error) {
    deps.log('error', 'sweep: bad arguments', {
      error: (error as Error).message,
    });
    return 2;
  }
  try {
    const report = await deps.sweep(options, deps.env);
    deps.log('info', 'sweep finished', { ...report });
    return 0;
  } catch (error) {
    deps.log('error', 'sweep failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return 1;
  }
}
