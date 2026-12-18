import { containerState } from './hangar.ts';
import {
  orchestrate,
  type OrchestrateDeps,
  type OrchestrateSummary,
} from './orchestrate.ts';
import { type JobSettings } from './spec.ts';

export interface FollowDeps extends OrchestrateDeps {
  /** Waits `ms` milliseconds. */
  sleep: (ms: number) => Promise<void>;
}

export interface FollowOptions {
  /**
   * No pass starts later than this many milliseconds after the first one, so
   * the command ends before the next scheduled run. 0 runs a single pass.
   */
  followMs: number;
  /** How often the containers of the running jobs are checked. */
  pollMs: number;
}

/** Jobs the pass created or found still running, whose exit starts the next step. */
export function activeJobs(summary: OrchestrateSummary): string[] {
  const steps = [
    summary.contract,
    summary.noticeImport,
    summary.assets,
    summary.master,
    summary.data,
  ];
  return steps.flatMap((step) =>
    step &&
    (step.status === 'created' ||
      step.status === 'pending' ||
      step.status === 'running')
      ? [step.job]
      : [],
  );
}

/**
 * Whether one of `jobs` has exited or is gone. A failed check counts as no
 * change: the next check or the next scheduled pass sees the job again.
 */
async function anyExited(
  deps: FollowDeps,
  jobs: readonly string[],
): Promise<boolean> {
  for (const job of jobs) {
    try {
      const container = await deps.hangar.get(job);
      if (!container || containerState(container).state === 'exited')
        return true;
    } catch (error) {
      deps.log('warn', 'could not check a running job', {
        error: error instanceof Error ? error.message : String(error),
        job,
      });
    }
  }
  return false;
}

/**
 * Runs passes back to back while jobs are running: after a pass that leaves a
 * job running, it checks that job's container every `pollMs` and runs the
 * next pass as soon as one exits, so the next step starts within seconds
 * instead of at the next scheduled run. Only the job containers are checked
 * between passes; Google Play, the game API and the catalog are read once per
 * pass. It stops when no job is running or `followMs` has passed, and
 * returns or throws what the last pass did.
 */
export async function orchestrateFollowing(
  deps: FollowDeps,
  settings: JobSettings,
  options: FollowOptions,
): Promise<OrchestrateSummary> {
  const deadline = deps.now().getTime() + options.followMs;
  for (let pass = 1; ; pass++) {
    let summary: OrchestrateSummary;
    let failure: unknown;
    try {
      summary = await orchestrate(deps, settings);
    } catch (error) {
      failure = error;
      const failed = (error as { summary?: OrchestrateSummary }).summary;
      if (!failed) throw error;
      summary = failed;
    }
    const jobs = activeJobs(summary);
    const finish = () => {
      if (failure !== undefined) throw failure;
      return summary;
    };
    if (jobs.length === 0 || deps.now().getTime() >= deadline) return finish();
    deps.log('info', 'following running jobs', { jobs, pass });
    let exited = false;
    while (!exited && deps.now().getTime() < deadline) {
      await deps.sleep(options.pollMs);
      exited = await anyExited(deps, jobs);
    }
    if (!exited) return finish();
  }
}
