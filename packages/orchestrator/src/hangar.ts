import { z } from 'zod';

/** Runs the `hangar` CLI with `args`, writing `stdin` to it; rejects on a non-zero exit. */
export type HangarRun = (
  args: readonly string[],
  stdin?: string,
) => Promise<{ stdout: string }>;

/** A failed `hangar` invocation; `stderr` is the CLI's own message. */
export class HangarError extends Error {
  readonly exitCode: number | undefined;
  readonly stderr: string;

  constructor(
    message: string,
    exitCode: number | undefined,
    stderr: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'HangarError';
    this.exitCode = exitCode;
    this.stderr = stderr;
  }
}

/** A string field Hangar may print as null; null reads as absent. */
const optionalString = z
  .string()
  .nullish()
  .transform((value) => value ?? undefined);

const conditionSchema = z.object({
  lastTransitionTime: optionalString,
  message: z.string().optional(),
  reason: z.string().optional(),
  status: z.string(),
  type: z.string(),
});

const metadataSchema = z.object({
  annotations: z
    .record(z.string(), z.string())
    .nullish()
    .transform((annotations) => annotations ?? {}),
  createTime: optionalString,
  name: z.string().min(1),
});

/** The parts of a Container this package reads; other fields are ignored. */
export const containerSchema = z.object({
  metadata: metadataSchema,
  status: z
    .object({ conditions: z.array(conditionSchema).default([]) })
    .default({ conditions: [] }),
});
export type Container = z.infer<typeof containerSchema>;

const containerListSchema = z.object({
  items: z.array(containerSchema).default([]),
});

/** The parts of a Disk this package reads; other fields are ignored. */
export const diskSchema = z.object({ metadata: metadataSchema });
export type Disk = z.infer<typeof diskSchema>;

const diskListSchema = z.object({
  items: z.array(diskSchema).default([]),
});

/** What a container is doing, from its `Ready` condition. */
export type ContainerState =
  /** Exited; `exitCode` is undefined when the message carries none. */
  | { exitCode: number | undefined; state: 'exited' }
  /** Not running yet or in between, such as pulling its image. */
  | { reason: string; state: 'pending' }
  | { state: 'running' };

export function containerState(container: Container): ContainerState {
  const ready = container.status.conditions.find((c) => c.type === 'Ready');
  if (ready?.status === 'CONDITION_STATUS_TRUE') return { state: 'running' };
  if (ready?.reason === 'Exited') {
    const code = /exited with code (-?\d+)/.exec(ready.message ?? '')?.[1];
    return {
      exitCode: code === undefined ? undefined : Number(code),
      state: 'exited',
    };
  }
  return { reason: ready?.reason ?? 'unknown', state: 'pending' };
}

/** A Container manifest for `hangar apply`. */
export interface ContainerManifest {
  apiVersion: 'compute.hangarlab.cloud/v1alpha1';
  kind: 'Container';
  metadata: { name: string; project: string };
  spec: {
    args: string[];
    /** Replaces the image's entrypoint. */
    command?: string[];
    env: { name: string; value: string }[];
    image: string;
    resources: { cpu: string; disk: string; memory: string };
    restartPolicy: 'RESTART_POLICY_NEVER';
    /** Joins the container to the tailnet as a node of its own. */
    tailscale?: { authSecret: string; hostname: string };
    volumes: {
      readOnly: boolean;
      source: string;
      sourceKind: 'FileShare';
      target: string;
      type: 'volume';
      /** Mounts this directory of the share instead of the whole share. */
      volume?: { subpath: string };
    }[];
  };
}

export interface HangarClient {
  /** Creates the container; refused when one with the same name exists. */
  create(manifest: ContainerManifest): Promise<void>;
  delete(name: string): Promise<void>;
  deleteDisk(name: string): Promise<void>;
  /** Undefined when no container has that name. */
  get(name: string): Promise<Container | undefined>;
  list(): Promise<Container[]>;
  listDisks(): Promise<Disk[]>;
}

const parseJson = (what: string, stdout: string): unknown => {
  try {
    return JSON.parse(stdout);
  } catch (error) {
    throw new Error(`hangar ${what} did not print JSON`, { cause: error });
  }
};

/** Containers of one Hangar project, through the `hangar` CLI. */
export function createHangarClient(
  deps: { hangar: HangarRun },
  options: { project: string },
): HangarClient {
  const run = (args: string[], stdin?: string) =>
    deps.hangar(['-p', options.project, ...args], stdin);
  return {
    async create(manifest) {
      await run(
        ['apply', '--create-only', '-f', '-'],
        JSON.stringify(manifest),
      );
    },
    async delete(name) {
      await run(['delete', 'ct', name]);
    },
    async deleteDisk(name) {
      await run(['delete', 'dk', name]);
    },
    async get(name) {
      let stdout: string;
      try {
        ({ stdout } = await run(['get', 'ct', name, '-o', 'json']));
      } catch (error) {
        if (error instanceof HangarError && /not_found/.test(error.stderr))
          return undefined;
        throw error;
      }
      return containerSchema.parse(parseJson(`get ct ${name}`, stdout));
    },
    async list() {
      const { stdout } = await run(['get', 'ct', '-o', 'json']);
      return containerListSchema.parse(parseJson('get ct', stdout)).items;
    },
    async listDisks() {
      const { stdout } = await run(['get', 'dk', '-o', 'json']);
      return diskListSchema.parse(parseJson('get dk', stdout)).items;
    },
  };
}
