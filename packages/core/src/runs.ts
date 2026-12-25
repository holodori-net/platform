import { randomBytes } from 'node:crypto';
import { z } from 'zod';

import type { S3Client } from './s3.ts';

import { type ErrorRecord, errorRecord } from './errors.ts';
import { stableJson } from './json.ts';

export interface RunDeps {
  bucket: string;
  now: () => Date;
  s3: S3Client;
}

export type RunStatus = 'failed' | 'running' | 'succeeded';

export interface StageRecord {
  error?: ErrorRecord;
  finishedAt?: string;
  name: string;
  startedAt: string;
  status: RunStatus;
}

export interface RunRecord {
  error?: ErrorRecord;
  finishedAt?: string;
  /** Input versions, such as `{ versionCode: '123' }`. */
  inputs: Record<string, string>;
  /** The step's output key: input versions plus the step's schemaVersion. */
  key: string;
  runId: string;
  schemaVersion: 1;
  stages: StageRecord[];
  startedAt: string;
  status: RunStatus;
  step: string;
  /** Counts the step reports about its work, kept after its logs are gone. */
  summary?: Record<string, unknown>;
  warnings: string[];
}

/** Marks a step's output as complete; downstream steps trust only this. */
export const doneSchema = z.object({
  key: z.string(),
  /**
   * What the step had to leave out of an output that is complete otherwise,
   * one message each; the orchestrator reports them until they are gone.
   */
  problems: z.array(z.string()).optional(),
  runId: z.string(),
  schemaVersion: z.number().int(),
});
export type DoneMarker = z.infer<typeof doneSchema>;

export interface Run {
  readonly record: RunRecord;
  /** Records `fn` as a named stage; a thrown error fails the stage and is rethrown. */
  stage<T>(name: string, fn: () => Promise<T>): Promise<T>;
  /** Sets the record's `summary`, saved with the next write. */
  summarize(summary: Record<string, unknown>): void;
  warn(message: string): void;
}

const iso = (deps: RunDeps) => deps.now().toISOString();

export function runKey(record: RunRecord): string {
  return `runs/${record.runId}.json`;
}

/**
 * Runs `fn` as one recorded execution of `step`: writes `runs/{runId}.json`
 * when it starts, after each stage and when it ends, with timings, warnings
 * and the full error chain. The result or error of `fn` is passed through.
 */
export async function recordRun<T>(
  deps: RunDeps,
  options: { inputs: Record<string, string>; key: string; step: string },
  fn: (run: Run) => Promise<T>,
): Promise<T> {
  const startedAt = iso(deps);
  const record: RunRecord = {
    inputs: options.inputs,
    key: options.key,
    runId: `${startedAt.replace(/[-:.]/g, '')}-${options.step}-${randomBytes(3).toString('hex')}`,
    schemaVersion: 1,
    stages: [],
    startedAt,
    status: 'running',
    step: options.step,
    warnings: [],
  };
  const save = () =>
    deps.s3.put(deps.bucket, runKey(record), stableJson(record), {
      cacheControl: 'no-cache',
      contentType: 'application/json',
    });
  await save();
  const run: Run = {
    record,
    async stage(name, stageFn) {
      const stage: StageRecord = {
        name,
        startedAt: iso(deps),
        status: 'running',
      };
      record.stages.push(stage);
      try {
        const result = await stageFn();
        stage.status = 'succeeded';
        return result;
      } catch (error) {
        stage.status = 'failed';
        stage.error = errorRecord(error);
        throw error;
      } finally {
        stage.finishedAt = iso(deps);
        await save();
      }
    },
    summarize(summary) {
      record.summary = summary;
    },
    warn(message) {
      record.warnings.push(message);
    },
  };
  try {
    const result = await fn(run);
    record.status = 'succeeded';
    return result;
  } catch (error) {
    record.status = 'failed';
    record.error = errorRecord(error);
    throw error;
  } finally {
    record.finishedAt = iso(deps);
    await save();
  }
}

/** Writes `{prefix}/_done.json` once the output under `prefix` is complete. */
export async function writeDone(
  deps: Pick<RunDeps, 'bucket' | 's3'>,
  prefix: string,
  marker: DoneMarker,
): Promise<void> {
  await deps.s3.put(deps.bucket, `${prefix}/_done.json`, stableJson(marker), {
    cacheControl: 'no-cache',
    contentType: 'application/json',
  });
}

/** The completion marker under `prefix`, or undefined when the output is incomplete. */
export async function readDone(
  deps: Pick<RunDeps, 'bucket' | 's3'>,
  prefix: string,
): Promise<DoneMarker | undefined> {
  const object = await deps.s3.get(deps.bucket, `${prefix}/_done.json`);
  if (!object) return undefined;
  return doneSchema.parse(JSON.parse(new TextDecoder().decode(object.body)));
}
