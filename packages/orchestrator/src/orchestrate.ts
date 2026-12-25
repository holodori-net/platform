import { type log, readDone, type S3Client } from '@holodori/core';
import {
  currentSchema,
  dataKey,
  dataKeys,
  dataPrefix,
  SWEEP_DUE_KEY,
  SWEEP_PREFIX,
  SWEEP_PURGE_PREFIX,
  sweepDueSchema,
  sweepKey,
  sweepPurgeSchema,
} from '@holodori/game-data';
import { renderKey, renderPrefix } from '@holodori/og/job';

import {
  containerCleanupReason,
  defaultCleanupPolicy,
  diskExpired,
  isJob,
} from './cleanup.ts';
import {
  type Container,
  containerState,
  type HangarClient,
  HangarError,
} from './hangar.ts';
import { type JobLogs } from './job-logs.ts';
import { type Probe, type ProbeStep } from './probe.ts';
import { type ReleaseDeps, type ReleaseReport, runRelease } from './release.ts';
import {
  dataJobName,
  dataJobSpec,
  DEFAULT_JOB_CPUS,
  jobCpus,
  type JobKind,
  jobManifest,
  type JobSettings,
  type JobSpec,
  renderJobName,
  renderJobSpec,
  sweepJobName,
  sweepJobSpec,
  sweepMode,
} from './spec.ts';

/**
 * What the archive step of the tools (`hd archive collect`) reports.
 * - `collected`: the gacha list was read and the archive brought up to date.
 * - `skipped`: nothing was collected; `reason` says why.
 */
export interface ArchiveResult {
  /** When a collection last succeeded. */
  collectedAt?: string;
  gachaRevision: string;
  /** Files written by the one-time import. */
  imported: number;
  /** Message of the last collection when it failed and none has run since. */
  lastError?: string;
  /** Both master versions, when they differ (`master-mismatch`). */
  masterVersions?: { archive: string; pipeline: string };
  /** Gachas archived for the first time. */
  newGachaIds: string[];
  /** How each part besides the gachas went, when a collection ran. */
  parts?: Record<string, ArchivePartReport>;
  reason?: string;
  /** Why the archive counts as stale, when collecting has not worked for too long. */
  stale?: string;
  status: 'collected' | 'skipped';
  /** Number of archive objects the collection wrote. */
  written: number;
}

export interface ArchivePartReport {
  deferred?: number;
  error?: string;
  reason?: string;
  status: string;
  written?: number;
}

/** A collection failed and the archive is stale; the message says why. */
export class ArchiveStaleError extends Error {
  override name = 'ArchiveStaleError';
}

/** A finished output the tools publish to its public repository (`hd mirror`). */
export type MirrorTarget =
  | { kind: 'archive' }
  | { kind: 'contract'; versionCode: number }
  | { kind: 'master'; masterVersion: string };

export interface OrchestrateDeps {
  /**
   * The archive step of the tools (`hd archive collect`), run in the pass
   * itself: imports the earlier archive once and, with a credential and at
   * most once an hour, reads the game's gacha list. `versionCode` is
   * undefined while the contract of the current app version is not finished;
   * `masterVersion` is the current master version, when it is known. Rejects
   * with `ArchiveStaleError` once the archive is stale.
   */
  archive: (
    versionCode: number | undefined,
    masterVersion: string | undefined,
  ) => Promise<ArchiveResult>;
  /** The pipeline bucket. */
  bucket: string;
  hangar: HangarClient;
  /**
   * Follower Jobs that copy each job container's output into Kubernetes
   * logs; none when undefined.
   */
  jobLogs?: JobLogs;
  log: typeof log;
  /** Publishes a finished output to its public repository (`hd mirror`); skips what is already published. */
  mirror: (target: MirrorTarget) => Promise<{ skipped: boolean }>;
  /** The current time; cleanup measures ages against it. */
  now: () => Date;
  /**
   * The tools' `hd probe`: the app version Google Play serves and the steps
   * the tools run as jobs, with the keys their outputs must record.
   */
  probe: () => Promise<Probe>;
  /**
   * Drops files a sweep deleted from the CDN, by object key. Without it the
   * sweep never deletes.
   */
  purgeObjects?: (keys: readonly string[]) => Promise<void>;
  /**
   * Makes the API load a new live version at once and purges the CDN
   * (`release.ts`); the step is off when undefined.
   */
  release?: ReleaseDeps;
  /**
   * The revision of the archived gachas, which the data build reads; the
   * archive step records it.
   */
  resolveGachaRevision: () => Promise<string>;
  s3: S3Client;
}

/**
 * - `done`: the output's `_done.json` records the expected key.
 * - `created`: the job container was created in this pass.
 * - `running` / `pending`: the job container exists and has not exited.
 * - `failed`: the job container exited without producing the output.
 */
export type StepStatus = 'created' | 'done' | 'failed' | 'pending' | 'running';

export interface StepReport {
  job: string;
  key: string;
  prefix: string;
  status: StepStatus;
}

/**
 * - `published`: this pass published the output.
 * - `skipped`: the output was already published.
 * - `failed`: publishing failed; the next pass tries again.
 */
export interface MirrorReport {
  repo: string;
  status: 'failed' | 'published' | 'skipped';
}

/**
 * - `collected` / `skipped`: what the archive step reports (`ArchiveResult`).
 * - `failed`: the step threw; `error` has the message.
 *
 * The pass fails for the archive only when it is stale (`stale`).
 */
export interface ArchiveReport {
  /** When a collection last succeeded. */
  collectedAt?: string;
  /** Message of the failure, when the step failed in this pass. */
  error?: string;
  gachaRevision?: string;
  /** Files the one-time import wrote in this pass. */
  imported?: number;
  /** Message of the last collection when it failed and none has run since. */
  lastError?: string;
  /** Both master versions, when they differ (`master-mismatch`). */
  masterVersions?: ArchiveResult['masterVersions'];
  newGachaIds?: string[];
  /** How each part besides the gachas went (events, exchanges). */
  parts?: ArchiveResult['parts'];
  reason?: ArchiveResult['reason'];
  /** Why the archive is stale; the same message is in `failures`. */
  stale?: string;
  status: 'failed' | ArchiveResult['status'];
  /** Number of archive objects the collection wrote in this pass. */
  written?: number;
}

export interface OrchestrateSummary {
  /** Undefined when the app version could not be resolved. */
  archive?: ArchiveReport;
  /** Undefined until the contract is done. */
  assets?: StepReport & { revisionId: string };
  /** Undefined when the app version could not be resolved. */
  contract?: StepReport;
  /** Undefined until master and assets are done. */
  data?: StepReport & { assetRevision: string; masterVersion: string };
  /** Containers deleted in this pass: finished or stale jobs and expired development containers. */
  deleted: string[];
  /** Expired development disks deleted in this pass. */
  deletedDisks: string[];
  /** Messages of every failure in this pass. */
  failures: string[];
  /**
   * Job containers this pass started a log follower for; undefined when
   * followers are off.
   */
  followed?: string[];
  /** The game is closed, so this pass could not ask for the master version. */
  maintenance?: true;
  /** Undefined until the contract is done. */
  master?: StepReport & { masterVersion: string };
  /** Publishing of finished outputs to the public repositories. */
  mirror: {
    archive?: MirrorReport;
    contract?: MirrorReport;
    master?: MirrorReport;
  };
  /**
   * The one-time copy of the earlier archive's announcements. Undefined when
   * the app version could not be resolved.
   */
  noticeImport?: StepReport;
  /**
   * Telling the API and the CDN about a new live version. Undefined when the
   * step is off.
   */
  release?: ReleaseReport;
  /**
   * The link preview images of the data build (`render pregen`). Undefined
   * until the data is done, or when the step is off.
   */
  render?: StepReport;
  /**
   * Marking and deleting stored files nothing uses (`sweep` of the data
   * image). Undefined until the link previews are drawn.
   */
  sweep?: StepReport;
  /** Deleted files this pass dropped from the CDN. */
  sweepPurged?: number;
  versionCode?: number;
}

/** A job container that exited without producing its output; it is left for a human. */
export class JobFailedError extends Error {
  readonly exitCode: number | undefined;
  readonly job: string;

  constructor(message: string, job: string, exitCode: number | undefined) {
    super(message);
    this.name = 'JobFailedError';
    this.job = job;
    this.exitCode = exitCode;
  }
}

/** A pass that finished its independent work but had failures. */
export class OrchestrateError extends Error {
  readonly summary: OrchestrateSummary;

  constructor(summary: OrchestrateSummary, options?: ErrorOptions) {
    super(`orchestrate failed: ${summary.failures.join('; ')}`, options);
    this.name = 'OrchestrateError';
    this.summary = summary;
  }
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Whether an error of the tools says the game is closed for maintenance. */
const inMaintenance = (message: string) => message.includes('IN_MAINTENANCE');

async function isDone(
  deps: Pick<OrchestrateDeps, 'bucket' | 's3'>,
  prefix: string,
  key: string,
): Promise<boolean> {
  return (await readDone(deps, prefix))?.key === key;
}

/**
 * Makes sure the job container `name` exists while its output is missing.
 * Never recreates an exited container: a failed job stays for a human to
 * inspect and delete, so a broken step cannot loop.
 */
async function ensureJob(
  deps: OrchestrateDeps,
  settings: JobSettings,
  job: {
    done: () => Promise<boolean>;
    key: string;
    kind: JobKind;
    name: string;
    spec: JobSpec;
  },
): Promise<StepStatus> {
  const fields = { job: job.name, key: job.key, step: job.kind };
  const container = await deps.hangar.get(job.name);
  if (!container) {
    const busy = await cpuBlocker(deps, settings, job);
    if (busy) {
      deps.log('info', 'job waits for another job', { ...fields, busy });
      return 'pending';
    }
    try {
      await deps.hangar.create(jobManifest(settings, job));
    } catch (error) {
      // Hangar refuses a container over the tenant's quota (which also
      // counts stopped containers): wait for room like any other job.
      if (
        error instanceof HangarError &&
        /resource_exhausted/.test(error.stderr)
      ) {
        deps.log('info', 'job waits for quota', {
          ...fields,
          error: error.stderr.trim(),
        });
        return 'pending';
      }
      throw error;
    }
    deps.log('info', 'job created', fields);
    return 'created';
  }
  const state = containerState(container);
  if (state.state === 'running') {
    deps.log('info', 'job still running', fields);
    return 'running';
  }
  if (state.state === 'pending') {
    deps.log('info', 'job not running yet', {
      ...fields,
      reason: state.reason,
    });
    return 'pending';
  }
  // The job may have written its marker after the first read.
  if (state.exitCode === 0 && (await job.done())) return 'done';
  const message =
    state.exitCode === 0
      ? `job ${job.name} exited with code 0 but its output does not record ${job.key}; delete the container to retry`
      : `job ${job.name} exited with ${state.exitCode === undefined ? 'an unknown code' : `code ${state.exitCode}`}; delete the container to retry`;
  throw new JobFailedError(message, job.name, state.exitCode);
}

/**
 * The job container that keeps `job` from starting now, if any. Job
 * containers that have not exited may use `settings.jobCpus` CPUs in all, so
 * the project stays within the CPUs it may allocate; a job that needs more on
 * its own starts only while no other job runs. Pregen runs beside the other
 * jobs when they fit, and gives way to the pipeline when they do not: a
 * pregen job in the way is deleted, and it picks up where it stopped (it
 * skips the images it has) once there is room again.
 */
async function cpuBlocker(
  deps: Pick<OrchestrateDeps, 'hangar' | 'log' | 'now'>,
  settings: JobSettings,
  job: { kind: JobKind; name: string },
): Promise<string | undefined> {
  const others = (await deps.hangar.list()).filter(
    (container) =>
      container.metadata.name !== job.name &&
      isJob(container.metadata.name) &&
      containerState(container).state !== 'exited',
  );
  const sweep = await sweepBlocker(deps, job, others);
  if (sweep) return sweep;
  // A sweep is small, and no other job waits for its CPU.
  let running = others
    .map((container) => container.metadata.name)
    .filter((name) => !name.startsWith('sweep-'));
  const budget = settings.jobCpus ?? DEFAULT_JOB_CPUS;
  const cpus = (name: string) => jobCpus(name, settings.toolCpus);
  const fits = () =>
    running.length === 0 ||
    running.reduce((sum, name) => sum + cpus(name), 0) + cpus(job.name) <=
      budget;
  if (fits()) return undefined;
  if (job.kind === 'render') return running[0];
  for (const name of running.filter((name) => name.startsWith('render-'))) {
    await deps.hangar.delete(name);
    deps.log('info', 'job preempted', { job: name, step: 'render' });
  }
  running = running.filter((name) => !name.startsWith('render-'));
  return fits() ? undefined : running[0];
}

/** The jobs that write or list the files a sweep looks at. */
const sweepExcludes = ['assets-', 'data-', 'render-', 'sweep-'];

/**
 * How long a sweep may hold up another job, from its creation. It ends
 * itself after 15 minutes (`SWEEP_TIMEOUT_MS` in @holodori/game-data); a
 * container still there after this is stuck and is deleted.
 */
const SWEEP_BLOCK_MS = 20 * 60 * 1000;

/**
 * The container that keeps `job` from starting because of a sweep: a sweep
 * runs alone among the jobs that write stored files or refer to them, so it
 * never deletes a file one of them just found in the store. A sweep that has
 * exited, or has run for too long, holds up nothing.
 */
async function sweepBlocker(
  deps: Pick<OrchestrateDeps, 'hangar' | 'log' | 'now'>,
  job: { kind: JobKind },
  running: readonly Container[],
): Promise<string | undefined> {
  if (job.kind === 'sweep')
    return running.find(({ metadata: { name } }) =>
      sweepExcludes.some((prefix) => name.startsWith(prefix)),
    )?.metadata.name;
  if (!sweepExcludes.includes(`${job.kind}-`)) return undefined;
  for (const { metadata } of running) {
    if (!metadata.name.startsWith('sweep-')) continue;
    const created = Date.parse(metadata.createTime ?? '');
    if (deps.now().getTime() - created < SWEEP_BLOCK_MS) return metadata.name;
    await deps.hangar.delete(metadata.name);
    deps.log('warn', 'stuck sweep deleted', {
      job: metadata.name,
      step: 'sweep',
    });
  }
  return undefined;
}

async function track(
  report: StepReport,
  ensure: () => Promise<StepStatus>,
): Promise<void> {
  try {
    report.status = await ensure();
  } catch (error) {
    report.status = 'failed';
    throw error;
  }
}

/** A step the tools run as a job: creates its job while its output is missing. */
async function runToolStep(
  deps: OrchestrateDeps,
  settings: JobSettings,
  report: StepReport,
  kind: JobKind,
  step: ProbeStep,
): Promise<void> {
  const done = () => isDone(deps, step.prefix, step.key);
  if (await done()) return;
  await track(report, () =>
    ensureJob(deps, settings, {
      done,
      key: step.key,
      kind,
      name: step.job,
      spec: step.spec,
    }),
  );
}

/** The report of a step the tools describe, until it is run. */
const stepReport = (step: ProbeStep): StepReport => ({
  job: step.job,
  key: step.key,
  prefix: step.prefix,
  status: 'done',
});

const mirrorRepos = {
  archive: 'archive',
  contract: 'android-protos',
  master: 'android-database',
} as const;

/**
 * Publishes a finished output. A failure is recorded and does not stop the
 * pass: publishing is retried by the next pass, and master does not need it.
 */
async function publish(
  deps: OrchestrateDeps,
  summary: OrchestrateSummary,
  failures: unknown[],
  target: MirrorTarget,
): Promise<void> {
  const report: MirrorReport = {
    repo: mirrorRepos[target.kind],
    status: 'failed',
  };
  summary.mirror[target.kind] = report;
  try {
    const result = await deps.mirror(target);
    report.status = result.skipped ? 'skipped' : 'published';
  } catch (error) {
    failures.push(error);
  }
}

/**
 * The archive step. It never stops the pass: the other steps do not need it,
 * and the data build goes on with the gachas already archived. A failed
 * collection is reported in the summary and logged as a warning, since the
 * step tries again within the hour. The pass fails for it only once the
 * archive is stale (collecting has failed three times in a row, or has not
 * succeeded for six hours), in every pass until a collection succeeds. A
 * collection last refused by the game's maintenance is no failure.
 */
async function runArchiveStep(
  deps: OrchestrateDeps,
  summary: OrchestrateSummary,
  failures: unknown[],
  versionCode: number | undefined,
  masterVersion: string | undefined,
): Promise<void> {
  try {
    const result = await deps.archive(versionCode, masterVersion);
    summary.archive = { ...result };
    if (result.stale && !inMaintenance(result.stale))
      failures.push(new ArchiveStaleError(result.stale));
  } catch (error) {
    summary.archive = { error: messageOf(error), status: 'failed' };
    if (
      error instanceof ArchiveStaleError &&
      !inMaintenance(summary.archive.error ?? '')
    ) {
      summary.archive.stale = error.message;
      failures.push(error);
    } else
      deps.log('warn', 'the archive step failed', {
        error: summary.archive.error,
        step: 'archive',
      });
  }
}

/**
 * The announcements of the earlier archive are copied into the bucket by a
 * job, once: it is created while `archive/import/notices/_done.json` is
 * missing and never again after it. Its failure is reported and holds back
 * nothing else.
 */
async function runNoticeImportStep(
  deps: OrchestrateDeps,
  settings: JobSettings,
  summary: OrchestrateSummary,
  failures: unknown[],
  step: ProbeStep,
): Promise<void> {
  const report = stepReport(step);
  summary.noticeImport = report;
  try {
    await runToolStep(deps, settings, report, 'archive', step);
  } catch (error) {
    report.status = 'failed';
    failures.push(error);
  }
}

/**
 * Steps 1 to 3: contract for the current app version, then master for it;
 * each finished output is published to its public repository.
 */
async function runSteps(
  deps: OrchestrateDeps,
  staticSettings: JobSettings,
  summary: OrchestrateSummary,
  failures: unknown[],
): Promise<void> {
  let probe = await deps.probe();
  const { versionCode } = probe;
  summary.versionCode = versionCode;

  const contract = stepReport(probe.contract);
  summary.contract = contract;
  const contractDone = () => isDone(deps, contract.prefix, contract.key);
  const contractReady = await contractDone();
  // The contract finished after the probe looked: the probe describes master
  // and assets only once it is done.
  if (contractReady && !probe.master && !probe.assets)
    probe = await deps.probe();
  const settings: JobSettings = {
    ...staticSettings,
    toolCpus: probe.jobCpus,
  };
  // The archive step checks its game sessions against the current master
  // version, which the probe resolved first; a failure to resolve it is
  // thrown where the master step needs it, below.
  const resolvedMaster = contractReady ? probe.master : undefined;
  // Before the jobs, so the data build below sees the gachas of this pass.
  await runArchiveStep(
    deps,
    summary,
    failures,
    contractReady ? versionCode : undefined,
    resolvedMaster && 'masterVersion' in resolvedMaster
      ? resolvedMaster.masterVersion
      : undefined,
  );
  // Whatever the step did: publishing is skipped while archive/ is unchanged,
  // and a publish that failed in an earlier pass is tried again here.
  await publish(deps, summary, failures, { kind: 'archive' });
  await runNoticeImportStep(
    deps,
    settings,
    summary,
    failures,
    probe.noticeImport,
  );
  if (!contractReady)
    await track(contract, () =>
      ensureJob(deps, settings, {
        done: contractDone,
        key: contract.key,
        kind: 'contract',
        name: contract.job,
        spec: probe.contract.spec,
      }),
    );
  // master and assets read the contract, so they wait until it is done.
  if (contract.status !== 'done') return;
  await publish(deps, summary, failures, { kind: 'contract', versionCode });
  // assets does not depend on master: a failure in one leaves the other going.
  try {
    const step = probe.assets;
    if (!step) throw new Error('the probe did not describe the asset step');
    if ('error' in step) throw new Error(step.error);
    const assets = { ...stepReport(step), revisionId: step.revisionId };
    summary.assets = assets;
    await runToolStep(deps, settings, assets, 'assets', step);
  } catch (error) {
    failures.push(error);
  }

  const step = probe.master;
  if (!step) throw new Error('the probe did not describe the master step');
  if ('error' in step) {
    if (!inMaintenance(step.error)) throw new Error(step.error);
    // Nothing is broken and nothing can change: the live data stays, and the
    // first pass after the maintenance goes on.
    summary.maintenance = true;
    deps.log('info', 'the game is in maintenance', { step: 'master' });
    return;
  }
  const { masterVersion } = step;
  const master = { ...stepReport(step), masterVersion };
  summary.master = master;
  await runToolStep(deps, settings, master, 'master', step);
  if (master.status !== 'done') return;
  await publish(deps, summary, failures, { kind: 'master', masterVersion });

  // The data build refers to the asset revision, so it waits for assets too.
  const assets = summary.assets;
  if (assets?.status !== 'done') return;
  // The data also holds the gachas of the archive, so a new or changed gacha
  // rebuilds it. While the archive cannot be read, a build with any gacha
  // revision counts, and a missing one is built with the gachas it can get.
  let gachaRevision: string | undefined;
  try {
    gachaRevision = await deps.resolveGachaRevision();
  } catch (error) {
    deps.log('warn', 'the gacha archive could not be read', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  const data = {
    assetRevision: assets.revisionId,
    // The key of the asset step, not only its revision: an export with new
    // rules changes the paths the data stores, so the data is built again.
    job: dataJobName(masterVersion, assets.key, gachaRevision),
    key: dataKey(masterVersion, assets.key, gachaRevision),
    masterVersion,
    prefix: dataPrefix(masterVersion),
    status: 'done' as StepStatus,
  };
  summary.data = data;
  const dataDone = async () => {
    const key = (await readDone(deps, data.prefix))?.key;
    return (
      key === data.key ||
      (gachaRevision === undefined && key?.startsWith(`${data.key}@g`) === true)
    );
  };
  if (!(await dataDone()))
    await track(data, () =>
      ensureJob(deps, settings, {
        done: dataDone,
        key: data.key,
        kind: 'data',
        name: data.job,
        spec: dataJobSpec(settings, {
          assetRevision: assets.revisionId,
          gachaRevision,
          masterVersion,
        }),
      }),
    );
  if (data.status !== 'done') return;
  const built = await readDone(deps, data.prefix);
  // The data is live without what its build could not read. Every pass fails
  // for it until a build reads it, so the alert stays open.
  for (const problem of built?.problems ?? [])
    failures.push(new Error(`the data is incomplete: ${problem}`));
  if (!settings.render) return;
  // The data's own key, which says what the build read; a build whose
  // gachas could not be read is drawn again once it is rebuilt.
  const dataBuild = built?.key ?? data.key;
  await runRenderStep(deps, settings, summary, failures, {
    dataKey: dataBuild,
    masterVersion,
  });
}

/**
 * Step 3d: draws the link preview images of the data build into the store,
 * once the API serves it (`render pregen`). Its failure holds back nothing.
 */
async function runRenderStep(
  deps: OrchestrateDeps,
  settings: JobSettings,
  summary: OrchestrateSummary,
  failures: unknown[],
  build: { dataKey: string; masterVersion: string },
): Promise<void> {
  const render: StepReport = {
    job: renderJobName(build.masterVersion, build.dataKey),
    key: renderKey(build.dataKey),
    prefix: renderPrefix(build.masterVersion),
    status: 'done',
  };
  summary.render = render;
  try {
    const done = () => isDone(deps, render.prefix, render.key);
    if (await done()) return;
    const spec = renderJobSpec(settings, {
      key: render.key,
      masterVersion: build.masterVersion,
    });
    if (!spec) return;
    await track(render, () =>
      ensureJob(deps, settings, {
        done,
        key: render.key,
        kind: 'render',
        name: render.job,
        spec,
      }),
    );
  } catch (error) {
    render.status = 'failed';
    failures.push(error);
  }
}

/**
 * Step 3e: looks for stored files nothing uses any more, once the link
 * previews of the live data are drawn. It runs once per pregen job, and when
 * it may delete also when files it marked are due. It holds back nothing.
 */
async function runSweepStep(
  deps: OrchestrateDeps,
  settings: JobSettings,
  summary: OrchestrateSummary,
  failures: unknown[],
): Promise<void> {
  const masterVersion = summary.data?.masterVersion;
  if (!masterVersion || summary.render?.status !== 'done') return;
  const renderKey = summary.render.key;
  const read = async (key: string) => {
    const object = await deps.s3.get(deps.bucket, key);
    return object && JSON.parse(new TextDecoder().decode(object.body));
  };
  const wanted = sweepMode(settings);
  // What is deleted has to leave the CDN too.
  const mode = { ...wanted, deletes: wanted.deletes && !!deps.purgeObjects };
  if (wanted.deletes && !mode.deletes)
    deps.log('warn', 'the sweep only lists: no CDN purge is configured', {
      step: 'sweep',
    });
  const key = sweepKey(renderKey, mode);
  const sweep: StepReport = {
    job: sweepJobName(masterVersion, key),
    key,
    prefix: SWEEP_PREFIX,
    status: 'done',
  };
  try {
    // After a rollback by hand the live version is not the one just drawn.
    const current = await read(dataKeys.current);
    if (
      !current ||
      currentSchema.parse(current).masterVersion !== masterVersion
    )
      return;
    summary.sweep = sweep;
    const done = async () => {
      if (!(await isDone(deps, SWEEP_PREFIX, key))) return false;
      if (!mode.deletes) return true;
      const due = await read(SWEEP_DUE_KEY);
      const dueAt = due && sweepDueSchema.parse(due).dueAt;
      return !dueAt || Date.parse(dueAt) > deps.now().getTime();
    };
    if (await done()) return;
    await track(sweep, () =>
      ensureJob(deps, settings, {
        done,
        key,
        kind: 'sweep',
        name: sweep.job,
        spec: sweepJobSpec(
          { ...settings, sweep: mode },
          { masterVersion, renderKey },
        ),
      }),
    );
  } catch (error) {
    sweep.status = 'failed';
    failures.push(error);
  }
}

/** Purge files (up to 1,000 keys each) one pass works off. */
const PURGES_PER_PASS = 3;

/**
 * Drops the files sweeps deleted from the CDN. The sweep lists them before
 * it deletes them, so this waits while one is running; a list is removed
 * only once its purge succeeded.
 */
async function purgeSwept(
  deps: OrchestrateDeps,
  summary: OrchestrateSummary,
  failures: unknown[],
): Promise<void> {
  if (!deps.purgeObjects) return;
  try {
    const files: string[] = [];
    for await (const { key } of deps.s3.list(deps.bucket, SWEEP_PURGE_PREFIX))
      files.push(key);
    if (files.length === 0) return;
    const running = (await deps.hangar.list()).some(
      (container) =>
        container.metadata.name.startsWith('sweep-') &&
        containerState(container).state !== 'exited',
    );
    if (running) return;
    for (const file of files.slice(0, PURGES_PER_PASS)) {
      const object = await deps.s3.get(deps.bucket, file);
      if (!object) continue;
      const { keys } = sweepPurgeSchema.parse(
        JSON.parse(new TextDecoder().decode(object.body)),
      );
      await deps.purgeObjects(keys);
      await deps.s3.delete(deps.bucket, file);
      summary.sweepPurged = (summary.sweepPurged ?? 0) + keys.length;
    }
  } catch (error) {
    failures.push(error);
  }
}

/**
 * Step 3c: once `data/current.json` names a build not released yet, every
 * API instance reloads and the CDN is purged. It runs in every pass, whatever
 * the other steps did, so a rollback by hand is released too; a failure is
 * retried by the next pass.
 */
async function runReleaseStep(
  deps: OrchestrateDeps,
  summary: OrchestrateSummary,
  failures: unknown[],
): Promise<void> {
  if (!deps.release) return;
  const report: ReleaseReport = { status: 'skipped' };
  summary.release = report;
  try {
    await runRelease({ ...deps, release: deps.release }, report);
  } catch (error) {
    report.status = 'failed';
    failures.push(error);
  }
}

/** Names of the job containers this pass tracks, once all of them are known. */
function currentJobs(summary: OrchestrateSummary): Set<string> | undefined {
  const { assets, contract, data, master, noticeImport, render, sweep } =
    summary;
  if (!contract || !master || !assets) return undefined;
  return new Set(
    [
      contract.job,
      master.job,
      assets.job,
      data?.job,
      noticeImport?.job,
      render?.job,
      sweep?.job,
    ].filter((job) => job !== undefined),
  );
}

/**
 * Makes sure every job container that has not exited has a log follower, so
 * one created in this pass is followed from its first line, and so are those
 * created before followers existed or whose follower could not be started in
 * an earlier pass. An exited container gets none: its output stays on Hangar
 * until cleanup deletes it.
 */
async function followJobLogs(
  deps: OrchestrateDeps,
  jobLogs: JobLogs,
  summary: OrchestrateSummary,
  failures: unknown[],
): Promise<void> {
  const followed: string[] = [];
  summary.followed = followed;
  for (const container of await deps.hangar.list()) {
    const job = container.metadata.name;
    if (!isJob(job) || containerState(container).state === 'exited') continue;
    try {
      if ((await jobLogs.follow(job)) === 'created') {
        followed.push(job);
        deps.log('info', 'job log follower created', { job });
      }
    } catch (error) {
      failures.push(error);
    }
  }
}

/**
 * Step 4: deletes what `cleanup.ts` calls stale: finished jobs, failed or
 * hung jobs no pass tracks any more, and expired development containers and
 * disks. Everything else in the project is left alone.
 */
async function cleanUp(
  deps: OrchestrateDeps,
  summary: OrchestrateSummary,
  keep: ReadonlySet<string>,
  failures: unknown[],
): Promise<void> {
  const context = {
    current: currentJobs(summary),
    keep,
    now: deps.now(),
    policy: defaultCleanupPolicy,
  };
  const remaining = new Set<string>();
  for (const container of await deps.hangar.list()) {
    const name = container.metadata.name;
    const reason = containerCleanupReason(container, context);
    if (!reason) {
      remaining.add(name);
      continue;
    }
    try {
      await deps.hangar.delete(name);
      summary.deleted.push(name);
      deps.log('info', 'container deleted', { job: name, reason });
    } catch (error) {
      remaining.add(name);
      failures.push(error);
    }
  }
  // A disk goes one pass after its container, once that is really gone.
  for (const disk of await deps.hangar.listDisks()) {
    const name = disk.metadata.name;
    if (
      summary.deleted.includes(name) ||
      !diskExpired(disk, remaining, context)
    )
      continue;
    try {
      await deps.hangar.deleteDisk(name);
      summary.deletedDisks.push(name);
      deps.log('info', 'disk deleted', { disk: name, reason: 'dev-expired' });
    } catch (error) {
      failures.push(error);
    }
  }
}

/**
 * One stateless pass: runs the archive step, starts the contract job for the
 * app version Google Play serves, or once that is done the master job for the
 * current master version and the assets job for the current asset revision
 * and then the data job, publishes
 * finished outputs to the public repositories, releases a new live data
 * version to the API and the CDN, sweeps the store for files nothing uses,
 * starts a log follower for each
 * job container that has none, and deletes finished and stale
 * containers and expired development disks. Independent work goes on
 * after a failure; every failure is then thrown as one OrchestrateError.
 */
export async function orchestrate(
  deps: OrchestrateDeps,
  settings: JobSettings,
): Promise<OrchestrateSummary> {
  const summary: OrchestrateSummary = {
    deleted: [],
    deletedDisks: [],
    failures: [],
    mirror: {},
  };
  const failures: unknown[] = [];
  try {
    await runSteps(deps, settings, summary, failures);
  } catch (error) {
    failures.push(error);
  }
  await runReleaseStep(deps, summary, failures);
  await runSweepStep(deps, settings, summary, failures);
  await purgeSwept(deps, summary, failures);
  if (deps.jobLogs)
    try {
      await followJobLogs(deps, deps.jobLogs, summary, failures);
    } catch (error) {
      failures.push(error);
    }
  const keep = new Set(
    failures.flatMap((error) =>
      error instanceof JobFailedError ? [error.job] : [],
    ),
  );
  try {
    await cleanUp(deps, summary, keep, failures);
  } catch (error) {
    failures.push(error);
  }
  summary.failures = failures.map(messageOf);
  deps.log(
    failures.length > 0 ? 'error' : 'info',
    'orchestrate pass finished',
    { ...summary },
  );
  if (failures.length > 0)
    throw new OrchestrateError(summary, {
      cause:
        failures.length === 1
          ? failures[0]
          : new AggregateError(failures, 'orchestrate failures'),
    });
  return summary;
}
