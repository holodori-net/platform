import { z } from 'zod';

const dnsLabel = z.string().regex(/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/);

/** How a job container runs, as the tools describe it. */
export const jobSpecSchema = z.object({
  args: z.array(z.string()).min(1),
  env: z.array(z.object({ name: z.string().min(1), value: z.string() })),
  /** The image reference, with its tag. */
  image: z.string().regex(/^[^\s:]+(:[\w][\w.-]*)?$/),
  resources: z.object({
    cpu: z.string().regex(/^\d+$/),
    disk: z.string().min(1),
    memory: z.string().min(1),
  }),
});
export type JobSpec = z.infer<typeof jobSpecSchema>;

/** A step the tools run as a Hangar job: its marker, its key and its job. */
export const probeStepSchema = z.object({
  job: dnsLabel,
  key: z.string().min(1),
  prefix: z.string().min(1),
  spec: jobSpecSchema,
});
export type ProbeStep = z.infer<typeof probeStepSchema>;

const failureSchema = z.object({ error: z.string() });

/**
 * What `hd probe` of the tools prints: the app version Google Play serves
 * and every step the tools run, with the key its `_done.json` must record.
 * `master` and `assets` are absent while the contract is not done, and are
 * `{ error }` when their version could not be resolved.
 */
export const probeSchema = z.object({
  assets: z
    .union([
      probeStepSchema.extend({ revisionId: z.string().min(1) }),
      failureSchema,
    ])
    .optional(),
  contract: probeStepSchema,
  /** CPUs of each kind of job container the tools start, by name prefix. */
  jobCpus: z.record(z.string().min(1), z.number().positive()),
  master: z
    .union([
      probeStepSchema.extend({ masterVersion: z.string().min(1) }),
      failureSchema,
    ])
    .optional(),
  noticeImport: probeStepSchema,
  versionCode: z.number().int().positive(),
});
export type Probe = z.infer<typeof probeSchema>;

/** The versions a probe takes as known instead of asking again. */
export interface ProbeKnown {
  assetRevision?: string;
  masterVersion?: string;
  versionCode?: number;
}

/** Runs `hd probe` with the values already known. */
export type RunProbe = (known: ProbeKnown) => Promise<Probe>;

/** The `hd probe` arguments for the values already known. */
export function probeArgs(known: ProbeKnown): string[] {
  return [
    'probe',
    ...(known.versionCode === undefined
      ? []
      : ['--version-code', String(known.versionCode)]),
    ...(known.masterVersion === undefined
      ? []
      : ['--master-version', known.masterVersion]),
    ...(known.assetRevision === undefined
      ? []
      : ['--asset-revision', known.assetRevision]),
  ];
}

/**
 * A probe that asks Google Play, the game API and the asset catalog at most
 * once with success per run: what a probe resolved is passed to the next one
 * as known, and once every version is known the last probe is reused without
 * running the tools again. A run lasts minutes, in which the versions hardly
 * change; the next run (the next CronJob) asks again. What could not be
 * resolved yet (the master version before the contract is done, or after a
 * failure) is asked again by the next probe.
 */
export function cachedProbe(run: RunProbe): () => Promise<Probe> {
  const known: ProbeKnown = {};
  let complete: Probe | undefined;
  return async () => {
    if (complete) return complete;
    const probe = await run({ ...known });
    known.versionCode = probe.versionCode;
    if (probe.master && 'masterVersion' in probe.master)
      known.masterVersion = probe.master.masterVersion;
    if (probe.assets && 'revisionId' in probe.assets)
      known.assetRevision = probe.assets.revisionId;
    if (known.masterVersion !== undefined && known.assetRevision !== undefined)
      complete = probe;
    return probe;
  };
}
