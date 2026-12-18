import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  createJobLogs,
  createKubernetesRequest,
  FOLLOW_SCRIPT,
  followerJob,
  followerName,
  type JobLogsSettings,
  KubernetesError,
  type KubernetesRequest,
} from '../src/job-logs.ts';

const settings: JobLogsSettings = {
  endpoint: 'https://hangar.example',
  image: 'ghcr.io/example/contract:abc',
  namespace: 'holodori',
  project: 'example-project',
  tokenSecret: 'hangar',
};

test('a follower Job runs hangar logs -f for its job, with the token from a Secret', () => {
  const job = followerJob(
    { ...settings, owner: { name: 'orchestrator', uid: 'uid-1' } },
    'contract-100',
  );
  assert.equal(job.metadata.name, 'logs-contract-100');
  assert.equal(job.metadata.namespace, 'holodori');
  assert.equal(job.metadata.labels['holodori.net/hangar-job'], 'contract-100');
  assert.equal(job.metadata.labels['app.kubernetes.io/component'], 'job-logs');
  assert.deepEqual(job.metadata.ownerReferences, [
    {
      apiVersion: 'batch/v1',
      blockOwnerDeletion: false,
      controller: false,
      kind: 'CronJob',
      name: 'orchestrator',
      uid: 'uid-1',
    },
  ]);
  assert.equal(job.spec.backoffLimit, 0);
  assert.equal(job.spec.ttlSecondsAfterFinished, 3 * 24 * 60 * 60);
  assert.equal(job.spec.activeDeadlineSeconds, 2 * 24 * 60 * 60);
  const pod = job.spec.template.spec;
  assert.equal(pod.automountServiceAccountToken, false);
  assert.equal(pod.restartPolicy, 'Never');
  assert.equal(pod.securityContext.runAsNonRoot, true);
  const [container] = pod.containers;
  assert.equal(container?.image, settings.image);
  assert.equal(container?.securityContext.readOnlyRootFilesystem, true);
  assert.deepEqual(container?.command, ['/bin/sh', '-c', FOLLOW_SCRIPT]);
  assert.deepEqual(container?.env, [
    { name: 'HOME', value: '/tmp' },
    { name: 'HANGAR_ENDPOINT', value: 'https://hangar.example' },
    { name: 'HANGAR_PROJECT', value: 'example-project' },
    { name: 'HANGAR_JOB', value: 'contract-100' },
    {
      name: 'HANGAR_TOKEN',
      valueFrom: { secretKeyRef: { key: 'HANGAR_TOKEN', name: 'hangar' } },
    },
  ]);
});

test('without an owner a follower Job has no ownerReferences', () => {
  assert.equal(
    'ownerReferences' in followerJob(settings, 'contract-100').metadata,
    false,
  );
});

test('long job names are shortened with a hash, and stay apart', () => {
  const a = `data-${'a'.repeat(70)}-1`;
  const b = `data-${'a'.repeat(70)}-2`;
  assert.equal(followerName(a).length, 63);
  assert.notEqual(followerName(a), followerName(b));
  assert.match(followerName(a), /^logs-data-a+-[0-9a-f]{8}$/);
  const job = followerJob(settings, a);
  assert.equal(job.metadata.labels['holodori.net/hangar-job'].length, 63);
  assert.equal(job.metadata.annotations['holodori.net/hangar-job'], a);
});

/** A Kubernetes API that records requests and answers from `answer`. */
function fakeApi(
  answer: (method: string, path: string) => { body?: unknown; status: number },
) {
  const requests: { body?: unknown; method: string; path: string }[] = [];
  const request: KubernetesRequest = async (method, path, body) => {
    requests.push({ body, method, path });
    const { body: response = {}, status } = answer(method, path);
    return { body: response, status };
  };
  return { request, requests };
}

test('follow creates the Job, and an existing one counts', async () => {
  let status = 201;
  const api = fakeApi(() => ({ status }));
  const jobLogs = createJobLogs({ request: api.request }, settings);
  assert.equal(await jobLogs.follow('master-0123'), 'created');
  status = 409;
  assert.equal(await jobLogs.follow('master-0123'), 'exists');
  assert.deepEqual(
    api.requests.map((r) => `${r.method} ${r.path}`),
    [
      'POST /apis/batch/v1/namespaces/holodori/jobs',
      'POST /apis/batch/v1/namespaces/holodori/jobs',
    ],
  );
  assert.equal(
    (api.requests[0]?.body as { metadata: { name: string } }).metadata.name,
    'logs-master-0123',
  );
});

test('follow throws the API message for another answer', async () => {
  const api = fakeApi(() => ({
    body: { kind: 'Status', message: 'jobs.batch is forbidden' },
    status: 403,
  }));
  const jobLogs = createJobLogs({ request: api.request }, settings);
  await assert.rejects(
    jobLogs.follow('master-0123'),
    (error: unknown) =>
      error instanceof KubernetesError &&
      error.status === 403 &&
      /logs-master-0123 \(HTTP 403\): jobs\.batch is forbidden/.test(
        error.message,
      ),
  );
});

test('the owner CronJob is looked up once, and again after a failure', async () => {
  let cronJobStatus = 500;
  const api = fakeApi((method) =>
    method === 'GET'
      ? { body: { metadata: { uid: 'uid-7' } }, status: cronJobStatus }
      : { status: 201 },
  );
  const jobLogs = createJobLogs(
    { request: api.request },
    { ...settings, ownerCronJob: 'orchestrator' },
  );
  await assert.rejects(jobLogs.follow('a'), KubernetesError);
  cronJobStatus = 200;
  await jobLogs.follow('b');
  await jobLogs.follow('c');
  assert.deepEqual(
    api.requests.map((r) => `${r.method} ${r.path}`),
    [
      'GET /apis/batch/v1/namespaces/holodori/cronjobs/orchestrator',
      'GET /apis/batch/v1/namespaces/holodori/cronjobs/orchestrator',
      'POST /apis/batch/v1/namespaces/holodori/jobs',
      'POST /apis/batch/v1/namespaces/holodori/jobs',
    ],
  );
  const posted = api.requests[2]?.body as {
    metadata: { ownerReferences: { uid: string }[] };
  };
  assert.equal(posted.metadata.ownerReferences[0]?.uid, 'uid-7');
});

test('requests carry the service account token, read for each request', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'job-logs-sa-'));
  const seen: {
    auth: string | undefined;
    body: string;
    method: string | undefined;
    url: string | undefined;
  }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString()));
    req.on('end', () => {
      seen.push({
        auth: req.headers.authorization,
        body,
        method: req.method,
        url: req.url,
      });
      res.writeHead(409, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: 'already exists' }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as { port: number };
    const request = createKubernetesRequest({
      apiUrl: `http://127.0.0.1:${port}`,
      serviceAccountDir: dir,
    });
    await writeFile(join(dir, 'token'), 'token-1\n');
    assert.deepEqual(await request('POST', '/apis/x', { a: 1 }), {
      body: { message: 'already exists' },
      status: 409,
    });
    await writeFile(join(dir, 'token'), 'token-2\n');
    await request('GET', '/apis/y');
    assert.deepEqual(seen, [
      {
        auth: 'Bearer token-1',
        body: '{"a":1}',
        method: 'POST',
        url: '/apis/x',
      },
      { auth: 'Bearer token-2', body: '', method: 'GET', url: '/apis/y' },
    ]);
  } finally {
    server.close();
  }
});

/**
 * Runs FOLLOW_SCRIPT with a fake `hangar` that logs its arguments and fails
 * its first `failures` `logs` calls.
 */
async function runScript(failures: number) {
  const dir = await mkdtemp(join(tmpdir(), 'job-logs-sh-'));
  const calls = join(dir, 'calls');
  await writeFile(
    join(dir, 'hangar'),
    `#!/bin/sh
echo "$*" >> "${calls}"
case "$*" in *" logs "*) ;; *) exit 0 ;; esac
n=$(grep -c ' logs ' "${calls}")
[ "$n" -gt ${failures} ] || exit 2
echo "tick from $HANGAR_JOB"
`,
  );
  await chmod(join(dir, 'hangar'), 0o755);
  const child = spawn('/bin/sh', ['-c', FOLLOW_SCRIPT], {
    env: {
      HANGAR_ENDPOINT: 'https://hangar.example',
      HANGAR_JOB: 'master-0123',
      HANGAR_PROJECT: 'example-project',
      HANGAR_RETRY_SECONDS: '0',
      PATH: `${dir}:/usr/bin:/bin`,
    },
  });
  let stdout = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.resume();
  const code = await new Promise<null | number>((resolve) =>
    child.on('close', resolve),
  );
  return {
    calls: (await readFile(calls, 'utf8')).trim().split('\n'),
    code,
    stdout,
  };
}

test('the follower script follows the job and exits with hangar', async () => {
  const { calls, code, stdout } = await runScript(0);
  assert.equal(code, 0);
  assert.equal(stdout, 'tick from master-0123\n');
  assert.deepEqual(calls, [
    'config set-context follower --endpoint https://hangar.example --use',
    '-p example-project logs ct master-0123 -f',
  ]);
});

test('the follower script retries a dropped connection from when it dropped', async () => {
  const { calls, code } = await runScript(2);
  assert.equal(code, 0);
  assert.equal(calls.length, 4);
  assert.equal(calls[1], '-p example-project logs ct master-0123 -f');
  assert.match(
    calls[3] ?? '',
    /^-p example-project logs ct master-0123 -f --since \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/,
  );
});

test('the follower script gives up after five attempts with the last status', async () => {
  const { calls, code } = await runScript(10);
  assert.equal(code, 2);
  assert.equal(calls.length, 6);
});
