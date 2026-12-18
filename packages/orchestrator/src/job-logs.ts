import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';

/**
 * Log followers: for every Hangar job container, a small Kubernetes Job in
 * the orchestrator's namespace runs `hangar logs ct <job> -f`, so the
 * container's output shows up in `kubectl logs` (and in Argo CD, under the
 * orchestrator CronJob) while it runs and for days after. `logs -f` waits
 * for a container that has not started yet, prints everything it writes and
 * returns 0 once it exits, whatever its exit code; its last line is
 * `hangar: exited with code N`.
 */

/** Settings of the follower Jobs; none of them is a secret. */
export interface JobLogsSettings {
  /** Hangar API endpoint the follower's `hangar` CLI talks to. */
  endpoint: string;
  /** Image with `hangar` and `/bin/sh`: the orchestrator's own. */
  image: string;
  namespace: string;
  /**
   * The CronJob the followers are listed under. It is an owner without
   * `controller`, so the CronJob's history limits never count or delete them.
   */
  owner?: undefined | { name: string; uid: string };
  project: string;
  /** Secret with the Hangar service token, under the key HANGAR_TOKEN. */
  tokenSecret: string;
}

/** Label every follower Job and its pod carry. */
export const componentLabel = 'app.kubernetes.io/component';
export const followerComponent = 'job-logs';
/** Label with the followed job's name (shortened past 63 characters). */
export const hangarJobLabel = 'holodori.net/hangar-job';
/** Annotation with the followed job's whole name. */
export const hangarJobAnnotation = 'holodori.net/hangar-job';

/** How long a follower may run: as long as a job may go without exiting (`hungJobTtlMs`). */
export const FOLLOW_DEADLINE_SECONDS = 2 * 24 * 60 * 60;
/** How long a finished follower and its log stay: as long as a failed job (`failedJobTtlMs`). */
export const FOLLOWER_TTL_SECONDS = 3 * 24 * 60 * 60;

/**
 * `value` when it fits in `length` characters, otherwise its start and the
 * first 8 hex digits of its sha256, so two long names stay apart.
 */
function shorten(value: string, length: number): string {
  if (value.length <= length) return value;
  const hash = createHash('sha256').update(value).digest('hex').slice(0, 8);
  return `${value.slice(0, length - 9)}-${hash}`;
}

/** The follower Job's name: `logs-` and the job's name, at most 63 characters. */
export const followerName = (job: string) => `logs-${shorten(job, 58)}`;

/**
 * The follower's script. A dropped connection is retried a few times from
 * the time it dropped (`--since`), so a line written in between can be
 * missed or printed twice; when every attempt fails the Job fails.
 */
export const FOLLOW_SCRIPT = `set -u
export HANGAR_CONFIG=/tmp/hangar/config.yaml
hangar config set-context follower --endpoint "$HANGAR_ENDPOINT" --use >/dev/null
since=
attempt=1
while :; do
  if [ -z "$since" ]; then
    hangar -p "$HANGAR_PROJECT" logs ct "$HANGAR_JOB" -f && exit 0
  else
    hangar -p "$HANGAR_PROJECT" logs ct "$HANGAR_JOB" -f --since "$since" && exit 0
  fi
  status=$?
  since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  [ "$attempt" -ge 5 ] && exit "$status"
  echo "follower: hangar logs exited with $status; retrying (attempt $attempt of 5)" >&2
  attempt=$((attempt + 1))
  sleep "\${HANGAR_RETRY_SECONDS:-15}"
done
`;

/** The Kubernetes Job that follows the output of the Hangar job container `job`. */
export function followerJob(settings: JobLogsSettings, job: string) {
  const labels = {
    'app.kubernetes.io/name': 'orchestrator',
    [componentLabel]: followerComponent,
    [hangarJobLabel]: shorten(job, 63),
  };
  return {
    apiVersion: 'batch/v1',
    kind: 'Job',
    metadata: {
      annotations: { [hangarJobAnnotation]: job },
      labels,
      name: followerName(job),
      namespace: settings.namespace,
      ...(settings.owner && {
        ownerReferences: [
          {
            apiVersion: 'batch/v1',
            blockOwnerDeletion: false,
            controller: false,
            kind: 'CronJob',
            name: settings.owner.name,
            uid: settings.owner.uid,
          },
        ],
      }),
    },
    spec: {
      activeDeadlineSeconds: FOLLOW_DEADLINE_SECONDS,
      backoffLimit: 0,
      template: {
        metadata: { annotations: { [hangarJobAnnotation]: job }, labels },
        spec: {
          automountServiceAccountToken: false,
          containers: [
            {
              command: ['/bin/sh', '-c', FOLLOW_SCRIPT],
              env: [
                { name: 'HOME', value: '/tmp' },
                { name: 'HANGAR_ENDPOINT', value: settings.endpoint },
                { name: 'HANGAR_PROJECT', value: settings.project },
                { name: 'HANGAR_JOB', value: job },
                {
                  name: 'HANGAR_TOKEN',
                  valueFrom: {
                    secretKeyRef: {
                      key: 'HANGAR_TOKEN',
                      name: settings.tokenSecret,
                    },
                  },
                },
              ],
              image: settings.image,
              name: 'logs',
              resources: {
                limits: { memory: '96Mi' },
                requests: { cpu: '5m', memory: '32Mi' },
              },
              securityContext: {
                allowPrivilegeEscalation: false,
                capabilities: { drop: ['ALL'] },
                readOnlyRootFilesystem: true,
              },
              volumeMounts: [{ mountPath: '/tmp', name: 'tmp' }],
            },
          ],
          restartPolicy: 'Never',
          securityContext: {
            runAsNonRoot: true,
            runAsUser: 1000,
            seccompProfile: { type: 'RuntimeDefault' },
          },
          volumes: [{ emptyDir: { sizeLimit: '16Mi' }, name: 'tmp' }],
        },
      },
      ttlSecondsAfterFinished: FOLLOWER_TTL_SECONDS,
    },
  };
}

/** One call to the Kubernetes API; resolves with any status. */
export type KubernetesRequest = (
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
) => Promise<{ body: unknown; status: number }>;

/** Thrown for an answer of the Kubernetes API this module does not expect. */
export class KubernetesError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'KubernetesError';
    this.status = status;
  }
}

/** The message of a Kubernetes `Status`, which never holds a secret. */
const statusMessage = (body: unknown) =>
  z.object({ message: z.string() }).safeParse(body).data?.message ??
  'no message';

export interface JobLogs {
  /** Makes sure a follower Job exists for the job container `job`. */
  follow(job: string): Promise<'created' | 'exists'>;
}

/**
 * Follower Jobs through the Kubernetes API. With `ownerCronJob`, the uid of
 * that CronJob is looked up once, at the first follower.
 */
export function createJobLogs(
  deps: { request: KubernetesRequest },
  options: Omit<JobLogsSettings, 'owner'> & {
    ownerCronJob?: string | undefined;
  },
): JobLogs {
  const { ownerCronJob, ...settings } = options;
  const base = `/apis/batch/v1/namespaces/${encodeURIComponent(settings.namespace)}`;
  let owner: Promise<JobLogsSettings['owner']> | undefined;
  const lookUpOwner = async () => {
    if (ownerCronJob === undefined) return undefined;
    const { body, status } = await deps.request(
      'GET',
      `${base}/cronjobs/${encodeURIComponent(ownerCronJob)}`,
    );
    if (status !== 200)
      throw new KubernetesError(
        `could not read CronJob ${ownerCronJob} (HTTP ${status}): ${statusMessage(body)}`,
        status,
      );
    const { uid } = z
      .object({ metadata: z.object({ uid: z.string().min(1) }) })
      .parse(body).metadata;
    return { name: ownerCronJob, uid };
  };
  return {
    async follow(job) {
      owner ??= lookUpOwner().catch((error: unknown) => {
        owner = undefined;
        throw error;
      });
      const manifest = followerJob({ ...settings, owner: await owner }, job);
      const { body, status } = await deps.request(
        'POST',
        `${base}/jobs`,
        manifest,
      );
      if (status === 201) return 'created';
      if (status === 409) return 'exists';
      throw new KubernetesError(
        `could not create Job ${manifest.metadata.name} (HTTP ${status}): ${statusMessage(body)}`,
        status,
      );
    },
  };
}

/** Where a pod finds its service account, by Kubernetes convention. */
export const SERVICE_ACCOUNT_DIR =
  '/var/run/secrets/kubernetes.io/serviceaccount';

/**
 * Requests to the API server from inside a pod, with the pod's service
 * account token, read again for every request since Kubernetes rotates it.
 * The API server's certificate must be trusted through NODE_EXTRA_CA_CERTS
 * (the service account's `ca.crt`).
 */
export function createKubernetesRequest(
  options: {
    /** The API server; default `https://kubernetes.default.svc`. */
    apiUrl?: string;
    serviceAccountDir?: string;
    timeoutMs?: number;
  } = {},
): KubernetesRequest {
  const apiUrl = options.apiUrl ?? 'https://kubernetes.default.svc';
  const dir = options.serviceAccountDir ?? SERVICE_ACCOUNT_DIR;
  return async (method, path, body) => {
    const token = (await readFile(`${dir}/token`, 'utf8')).trim();
    const response = await fetch(new URL(path, apiUrl), {
      body: body === undefined ? null : JSON.stringify(body),
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      method,
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Not JSON: the text itself, for the error message.
    }
    return { body: parsed, status: response.status };
  };
}

/** The pod's own namespace, from its service account. */
export async function podNamespace(
  serviceAccountDir = SERVICE_ACCOUNT_DIR,
): Promise<string> {
  return (await readFile(`${serviceAccountDir}/namespace`, 'utf8')).trim();
}
