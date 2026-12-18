import { loadConfig, stableJson } from '@holodori/core';
import { createHash } from 'node:crypto';
import { z } from 'zod';

import { createHangarRun } from './command.ts';
import { HangarError, type HangarRun } from './hangar.ts';

/**
 * Annotation that records the SHA-256 of the manifest a long-running
 * container was last applied from, so an unchanged manifest is never applied
 * twice (applying restarts the container).
 */
export const manifestAnnotation = 'holodori.net/manifest-sha256';

/** The parts of a Container manifest this module checks; the rest goes to Hangar as it is. */
const manifestSchema = z
  .object({
    apiVersion: z.literal('compute.hangarlab.cloud/v1alpha1'),
    kind: z.literal('Container'),
    metadata: z
      .object({
        annotations: z.record(z.string(), z.string()).optional(),
        name: z.string().regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/),
        project: z.string().min(1),
      })
      .loose(),
    spec: z.object({ image: z.string().min(1) }).loose(),
  })
  .loose();

const liveSchema = z.object({
  metadata: z.object({
    annotations: z
      .record(z.string(), z.string())
      .nullish()
      .transform((annotations) => annotations ?? {}),
  }),
  spec: z.object({ image: z.string() }).loose().optional(),
  status: z
    .object({
      conditions: z
        .array(
          z.object({
            lastTransitionTime: z.string().nullish(),
            message: z.string().nullish(),
            reason: z.string().nullish(),
            status: z.string(),
            type: z.string(),
          }),
        )
        .default([]),
    })
    .default({ conditions: [] }),
});
type Live = z.infer<typeof liveSchema>;

const readyOf = (live: Live) =>
  live.status.conditions.find((condition) => condition.type === 'Ready');

export interface DeployResult {
  image: string;
  name: string;
  /** `applied`: the manifest changed and the container runs it now. */
  status: 'applied' | 'unchanged';
}

export interface DeployDeps {
  hangar: HangarRun;
  log: (
    level: 'info' | 'warn',
    message: string,
    fields?: Record<string, unknown>,
  ) => void;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
}

/**
 * Brings the long-running container of `manifestText` (a Container manifest
 * as JSON) up to date with `hangar apply`, unless it already runs that exact
 * manifest, and waits until it runs again. A container that has not left its
 * old Ready state within `settleMs` of the apply was updated in place.
 */
export async function deployContainer(
  deps: DeployDeps,
  options: {
    manifestText: string;
    pollMs?: number;
    project: string;
    settleMs?: number;
    timeoutMs?: number;
  },
): Promise<DeployResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(options.manifestText);
  } catch (error) {
    throw new Error('the container manifest is not JSON', { cause: error });
  }
  const manifest = manifestSchema.parse(parsed);
  const { name, project } = manifest.metadata;
  if (project !== options.project)
    throw new Error(
      `the manifest of ${name} belongs to another project than HANGAR_PROJECT`,
    );
  const annotations = Object.fromEntries(
    Object.entries(manifest.metadata.annotations ?? {}).filter(
      ([key]) => key !== manifestAnnotation,
    ),
  );
  const desired = {
    ...manifest,
    metadata: { ...manifest.metadata, annotations },
  };
  const hash = createHash('sha256').update(stableJson(desired)).digest('hex');
  const run = (args: string[], stdin?: string) =>
    deps.hangar(['-p', project, ...args], stdin);
  const get = async (): Promise<Live | undefined> => {
    try {
      const { stdout } = await run(['get', 'ct', name, '-o', 'json']);
      return liveSchema.parse(JSON.parse(stdout));
    } catch (error) {
      if (error instanceof HangarError && /not_found/.test(error.stderr))
        return undefined;
      throw error;
    }
  };
  const result = { image: manifest.spec.image, name };

  const before = await get();
  if (
    before?.metadata.annotations[manifestAnnotation] === hash &&
    readyOf(before)?.status === 'CONDITION_STATUS_TRUE'
  ) {
    deps.log('info', 'container already runs its manifest', result);
    return { ...result, status: 'unchanged' };
  }

  const appliedAt = deps.now().getTime();
  const previousTransition = before && readyOf(before)?.lastTransitionTime;
  await run(
    ['apply', '-f', '-'],
    JSON.stringify({
      ...desired,
      metadata: {
        ...desired.metadata,
        annotations: { ...annotations, [manifestAnnotation]: hash },
      },
    }),
  );
  deps.log('info', 'container manifest applied', result);

  const timeoutMs = options.timeoutMs ?? 10 * 60_000;
  const settleMs = options.settleMs ?? 60_000;
  for (;;) {
    await deps.sleep(options.pollMs ?? 10_000);
    const live = await get();
    const ready = live && readyOf(live);
    const elapsed = deps.now().getTime() - appliedAt;
    if (live && ready?.reason === 'Exited')
      throw new Error(
        `${name} exited after the apply: ${ready.message ?? 'no message'}`,
      );
    const running =
      ready?.status === 'CONDITION_STATUS_TRUE' &&
      live?.spec?.image === manifest.spec.image;
    // Running again since the apply, or never stopped: updated in place.
    if (
      running &&
      (ready.lastTransitionTime !== previousTransition || elapsed >= settleMs)
    ) {
      deps.log('info', 'container runs its new manifest', result);
      return { ...result, status: 'applied' };
    }
    if (elapsed >= timeoutMs)
      throw new Error(
        `${name} did not run its new manifest within ${Math.round(timeoutMs / 1000)} s (${ready?.reason ?? 'no state'})`,
      );
  }
}

const deployEnvSchema = z.object({
  HANGAR_ENDPOINT: z
    .url({ protocol: /^https$/ })
    .default('https://api.hangarlab.cloud'),
  HANGAR_PROJECT: z.string().regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/),
  HANGAR_TOKEN: z.string().min(1),
});

/**
 * Entry point of `orchestrator deploy-container <manifest.json>`, configured from the
 * environment (HANGAR_TOKEN, HANGAR_PROJECT, HANGAR_ENDPOINT).
 */
export async function deployContainerCommand(
  manifestText: string,
  env: Record<string, string | undefined> = process.env,
  log: DeployDeps['log'] = () => {},
): Promise<DeployResult> {
  const config = loadConfig(deployEnvSchema, env);
  return deployContainer(
    {
      hangar: createHangarRun({
        endpoint: config.HANGAR_ENDPOINT,
        token: config.HANGAR_TOKEN,
      }),
      log,
      now: () => new Date(),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
    { manifestText, project: config.HANGAR_PROJECT },
  );
}
