import type { log } from '@holodori/core';

import type { DeployResult } from './deploy.ts';
import type { OrchestrateSummary } from './orchestrate.ts';

type Env = Record<string, string | undefined>;
type Fields = Record<string, unknown>;

/** What the orchestrator command line needs from the outside world. */
export interface OrchestratorCliDeps {
  /** `deployContainerCommand`. */
  deployContainer: (
    manifestText: string,
    env: Env,
    logLine: typeof log,
  ) => Promise<DeployResult>;
  env: Env;
  log: typeof log;
  /** `orchestrateCommand`. */
  orchestrate: (env: Env) => Promise<OrchestrateSummary>;
  readFile: (path: string) => Promise<string>;
  /** Human-readable output (usage text). */
  stderr: (text: string) => void;
  stdout: (text: string) => void;
}

export const orchestratorUsage = `Usage: orchestrator <command>

Commands:
  orchestrator orchestrate
      One scheduler pass: probes the game through the tools' hd CLI, starts
      the next pipeline jobs on Hangar, follows them and releases new data.
  orchestrator deploy-container <manifest.json>
      Applies a Hangar container manifest when its content changed.
`;

class UsageError extends Error {}

/** The fields the finished line logs for one orchestrator pass. */
export function summaryFields(summary: OrchestrateSummary): Fields {
  return {
    archive: summary.archive?.status,
    archiveError: summary.archive?.error,
    archiveParts:
      summary.archive?.parts &&
      Object.fromEntries(
        Object.entries(summary.archive.parts).map(([part, report]) => [
          part,
          report.error ?? report.reason ?? report.status,
        ]),
      ),
    archiveReason: summary.archive?.reason,
    assetRevision: summary.assets?.revisionId,
    assets: summary.assets?.status,
    contract: summary.contract?.status,
    data: summary.data?.status,
    deleted: summary.deleted,
    deletedDisks: summary.deletedDisks,
    master: summary.master?.status,
    mirrorArchive: summary.mirror.archive?.status,
    mirrorContract: summary.mirror.contract?.status,
    mirrorMaster: summary.mirror.master?.status,
    release: summary.release?.status,
    sweep: summary.sweep?.status,
    sweepPurged: summary.sweepPurged,
    versionCode: summary.versionCode,
  };
}

const commands = {
  'deploy-container': async (
    deps: OrchestratorCliDeps,
    args: readonly string[],
  ): Promise<Fields> => {
    const [file] = args;
    if (args.length !== 1 || file === undefined || file.startsWith('-'))
      throw new UsageError(
        'deploy-container takes exactly one <manifest.json>',
      );
    return {
      ...(await deps.deployContainer(
        await deps.readFile(file),
        deps.env,
        deps.log,
      )),
    };
  },
  orchestrate: async (
    deps: OrchestratorCliDeps,
    args: readonly string[],
  ): Promise<Fields> => {
    if (args.length > 0) throw new UsageError('orchestrate takes no arguments');
    return summaryFields(await deps.orchestrate(deps.env));
  },
} as const;

/** Runs `orchestrator <command> …` and returns the process exit code. */
export async function runOrchestratorCli(
  deps: OrchestratorCliDeps,
  argv: readonly string[],
): Promise<number> {
  const [name, ...args] = argv;
  if (name === undefined || name === 'help' || name === '--help') {
    (name === undefined ? deps.stderr : deps.stdout)(orchestratorUsage);
    return name === undefined ? 2 : 0;
  }
  if (!Object.hasOwn(commands, name)) {
    deps.stderr(
      `orchestrator: unknown command: ${name}\n\n${orchestratorUsage}`,
    );
    return 2;
  }
  const command = name as keyof typeof commands;
  try {
    const fields = await commands[command](deps, args);
    deps.log('info', `orchestrator ${command} finished`, {
      command,
      ...fields,
    });
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      deps.stderr(
        `orchestrator ${command}: ${error.message}\n\n${orchestratorUsage}`,
      );
      return 2;
    }
    const message = error instanceof Error ? error.message : String(error);
    deps.log('error', `orchestrator ${command} failed`, {
      command,
      error: message,
    });
    return 1;
  }
}
