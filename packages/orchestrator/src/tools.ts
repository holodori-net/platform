import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

/**
 * Runs one command of the tools' `hd` CLI and returns its result; rejects
 * with a `ToolError` that carries the error's name when the command fails.
 */
export type RunTool = (args: readonly string[]) => Promise<unknown>;

/** A failed `hd` command of the tools; `errorName` is the error's own name. */
export class ToolError extends Error {
  readonly errorName: string;

  constructor(message: string, errorName: string) {
    super(message);
    this.name = 'ToolError';
    this.errorName = errorName;
  }
}

/** What `hd --output <file>` writes. */
export const toolOutputSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), result: z.unknown() }),
  z.object({
    error: z.object({ message: z.string(), name: z.string() }),
    ok: z.literal(false),
  }),
]);

/** Variables of this process the tools never get: they are the orchestrator's own secrets. */
const ownSecrets = new Set(['CLOUDFLARE_API_TOKEN', 'HANGAR_TOKEN']);

/**
 * Runs `command` (the tools' `hd`, such as `node dist/main.js`) as a child
 * process with `--output` in a temporary directory. Its log lines go to this
 * process's stdout and stderr as they come; its environment is this one's
 * without the orchestrator's own secrets.
 */
export function createToolRun(options: {
  command: readonly [string, ...string[]];
  env: Record<string, string | undefined>;
  timeoutMs: number;
}): RunTool {
  const env = Object.fromEntries(
    Object.entries(options.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !ownSecrets.has(entry[0]),
    ),
  );
  const [command, ...prefix] = options.command;
  return async (args) => {
    const dir = await mkdtemp(join(tmpdir(), 'holodori-tool-'));
    const file = join(dir, 'result.json');
    try {
      const exit = await new Promise<string | undefined>((resolve, reject) => {
        const child = spawn(command, [...prefix, '--output', file, ...args], {
          env,
          stdio: ['ignore', 'inherit', 'inherit'],
          timeout: options.timeoutMs,
        });
        child.on('error', reject);
        child.on('close', (code, signal) =>
          resolve(
            code === 0
              ? undefined
              : signal
                ? `was killed by ${signal}`
                : `exited with code ${code}`,
          ),
        );
      });
      let text: string | undefined;
      try {
        text = await readFile(file, 'utf8');
      } catch {
        // No result: the command did not get to write one.
      }
      const what = `hd ${args[0] ?? ''}`;
      if (text === undefined)
        throw new ToolError(
          `${what} ${exit ?? 'exited'} without a result`,
          'Error',
        );
      const output = toolOutputSchema.parse(JSON.parse(text));
      if (!output.ok)
        throw new ToolError(output.error.message, output.error.name);
      return output.result;
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  };
}
