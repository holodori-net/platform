import { type Container, containerState, type Disk } from './hangar.ts';

/** Prefixes of the one-shot job containers the pipeline creates. */
export const jobPrefixes = [
  'archive-',
  'assets-',
  'contract-',
  'data-',
  'master-',
  'mirror-',
  'render-',
  'sweep-',
] as const;

/** Prefix of the development containers and disks of `scripts/hangar-dev.sh`. */
export const devPrefix = 'dev-';

/**
 * Names cleanup never deletes, whatever the rules below say: the object
 * store and the development box.
 */
const protectedNames = new Set(['claude-dev', 'garage']);

/** When a `dev-*` container or disk may be deleted (RFC 3339). */
export const expiresAtAnnotation = 'holodori.net/expires-at';

export interface CleanupPolicy {
  /** Life of a `dev-*` object that carries no usable expiry annotation, from its creation. */
  devTtlMs: number;
  /** How long a failed job container no pass tracks any more stays for inspection, from its exit. */
  failedJobTtlMs: number;
  /** How long a job container no pass tracks any more may go without exiting, from its creation. */
  hungJobTtlMs: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const defaultCleanupPolicy: CleanupPolicy = {
  devTtlMs: 7 * DAY_MS,
  failedJobTtlMs: 3 * DAY_MS,
  hungJobTtlMs: 2 * DAY_MS,
};

export interface CleanupContext {
  /**
   * Names of the job containers this pass tracks. Undefined when the pass
   * could not work out all of them; then only finished jobs are deleted.
   */
  current: ReadonlySet<string> | undefined;
  /** Job containers this pass reported as failed; never deleted. */
  keep: ReadonlySet<string>;
  now: Date;
  policy: CleanupPolicy;
}

/** Whether `name` is one of the pipeline's job containers. */
export const isJob = (name: string) =>
  jobPrefixes.some((prefix) => name.startsWith(prefix));

const isDev = (name: string) => name.startsWith(devPrefix);

/** Milliseconds since `time`; undefined when it is missing or not a date. */
function age(now: Date, time: string | undefined): number | undefined {
  if (time === undefined) return undefined;
  const at = Date.parse(time);
  return Number.isNaN(at) ? undefined : now.getTime() - at;
}

const olderThan = (now: Date, time: string | undefined, ttlMs: number) =>
  (age(now, time) ?? -1) > ttlMs;

/**
 * Whether a `dev-*` object is past its life: its expiry annotation when that
 * is a date, otherwise its creation time plus the default. An object with
 * neither is kept.
 */
function devExpired(
  metadata: Disk['metadata'],
  context: Pick<CleanupContext, 'now' | 'policy'>,
): boolean {
  const expiresAt = Date.parse(metadata.annotations[expiresAtAnnotation] ?? '');
  if (!Number.isNaN(expiresAt)) return context.now.getTime() > expiresAt;
  return olderThan(context.now, metadata.createTime, context.policy.devTtlMs);
}

/**
 * Why cleanup deletes `container`, or undefined when it stays.
 *
 * - `finished`: a job that exited with code 0.
 * - `failed-stale`: a failed job no pass tracks any more, past its time for inspection.
 * - `superseded`: a running assets job no pass tracks any more while the
 *   pass tracks another one: an export for older rules or an older revision,
 *   which only competes with the current one for CPU and quota.
 * - `hung-stale`: a job no pass tracks any more that never exited.
 * - `dev-expired`: a development container past its expiry.
 *
 * A failed job the current pass still wants is never deleted here: it stays
 * for a human, so a broken step cannot loop.
 */
export function containerCleanupReason(
  container: Container,
  context: CleanupContext,
):
  | 'dev-expired'
  | 'failed-stale'
  | 'finished'
  | 'hung-stale'
  | 'superseded'
  | undefined {
  const { name } = container.metadata;
  if (protectedNames.has(name)) return undefined;
  if (isDev(name)) {
    return devExpired(container.metadata, context) ? 'dev-expired' : undefined;
  }
  if (!isJob(name) || context.keep.has(name)) return undefined;
  const state = containerState(container);
  if (state.state === 'exited' && state.exitCode === 0) return 'finished';
  if (!context.current || context.current.has(name)) return undefined;
  if (state.state === 'exited') {
    const exited = container.status.conditions.find(
      (c) => c.type === 'Ready',
    )?.lastTransitionTime;
    return olderThan(
      context.now,
      exited ?? container.metadata.createTime,
      context.policy.failedJobTtlMs,
    )
      ? 'failed-stale'
      : undefined;
  }
  if (
    name.startsWith('assets-') &&
    [...context.current].some((job) => job.startsWith('assets-'))
  )
    return 'superseded';
  return olderThan(
    context.now,
    container.metadata.createTime,
    context.policy.hungJobTtlMs,
  )
    ? 'hung-stale'
    : undefined;
}

/**
 * Whether cleanup deletes `disk`: a `dev-*` disk past its expiry whose
 * container is gone. `containers` are the names that still exist.
 */
export function diskExpired(
  disk: Disk,
  containers: ReadonlySet<string>,
  context: Pick<CleanupContext, 'now' | 'policy'>,
): boolean {
  const { name } = disk.metadata;
  return (
    !protectedNames.has(name) &&
    isDev(name) &&
    !containers.has(name) &&
    devExpired(disk.metadata, context)
  );
}
