import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { KubernetesRequest } from '../src/job-logs.ts';

import { orchestrate, OrchestrateError } from '../src/orchestrate.ts';
import {
  createApiReload,
  createCloudflareObjectPurge,
  createCloudflarePurge,
  RELEASED_KEY,
  type ReleaseDeps,
  type ReleaseReport,
  runRelease,
} from '../src/release.ts';
import { fakeDeps, memoryS3, settings } from './fixtures/fakes.ts';

const current = (masterVersion: string, builtAt = '2026-12-18T00:00:00.000Z') =>
  JSON.stringify({
    assetRevision: 'r1',
    builtAt,
    masterVersion,
    previous: null,
    schemaVersion: 13,
    versionCode: 100,
  });

function setup(
  objects: Record<string, string>,
  serves: (null | string)[] = ['v2', 'v2'],
) {
  const store = new Map(
    Object.entries(objects).map(([key, value]) => [`pipeline/${key}`, value]),
  );
  const calls: string[] = [];
  const release: ReleaseDeps = {
    purge: async () => {
      calls.push('purge');
    },
    reload: async () => {
      calls.push('reload');
      return serves.map((masterVersion, i) => ({
        instance: `10.0.0.${i + 1}:3000`,
        masterVersion,
      }));
    },
  };
  const deps = {
    bucket: 'pipeline',
    log: () => {},
    now: () => new Date('2026-12-18T01:00:00.000Z'),
    release,
    s3: memoryS3(store),
  };
  return { calls, deps, store };
}

test('releases a live version that was not released yet, then records it', async () => {
  const { calls, deps, store } = setup({ 'data/current.json': current('v2') });
  const report: ReleaseReport = { status: 'skipped' };
  await runRelease(deps, report);
  assert.deepEqual(calls, ['reload', 'purge']);
  assert.deepEqual(report, {
    instances: 2,
    masterVersion: 'v2',
    purged: true,
    status: 'released',
  });
  assert.deepEqual(JSON.parse(store.get(`pipeline/${RELEASED_KEY}`) ?? ''), {
    builtAt: '2026-12-18T00:00:00.000Z',
    masterVersion: 'v2',
    releasedAt: '2026-12-18T01:00:00.000Z',
  });

  // The next pass finds it released.
  const again: ReleaseReport = { status: 'skipped' };
  await runRelease(deps, again);
  assert.deepEqual(calls, ['reload', 'purge']);
  assert.deepEqual(again, { masterVersion: 'v2', status: 'skipped' });
});

test('releases the same version again when it was rebuilt or rolled back', async () => {
  const { calls, deps } = setup({
    'data/_released.json': JSON.stringify({
      builtAt: '2026-12-17T00:00:00.000Z',
      masterVersion: 'v2',
      releasedAt: '2026-12-17T00:01:00.000Z',
    }),
    'data/current.json': current('v2'),
  });
  await runRelease(deps, { status: 'skipped' });
  assert.deepEqual(calls, ['reload', 'purge']);
});

test('does nothing without a live version', async () => {
  const { calls, deps } = setup({});
  const report: ReleaseReport = { status: 'skipped' };
  await runRelease(deps, report);
  assert.deepEqual(calls, []);
  assert.deepEqual(report, { status: 'skipped' });
});

test('fails without purging or recording while an instance serves another version', async () => {
  const { calls, deps, store } = setup({ 'data/current.json': current('v2') }, [
    'v2',
    'v1',
  ]);
  const report: ReleaseReport = { status: 'skipped' };
  await assert.rejects(
    runRelease(deps, report),
    /10\.0\.0\.2:3000 serves v1 instead of v2/,
  );
  assert.deepEqual(calls, ['reload']);
  assert.equal(report.status, 'failed');
  assert.equal(store.has(`pipeline/${RELEASED_KEY}`), false);
});

test('fails when no API instance is ready', async () => {
  const { deps } = setup({ 'data/current.json': current('v2') }, []);
  await assert.rejects(runRelease(deps, { status: 'skipped' }), /no API/);
});

test('records the release without a purge when no CDN is configured', async () => {
  const { deps, store } = setup({ 'data/current.json': current('v2') });
  const report: ReleaseReport = { status: 'skipped' };
  await runRelease(
    { ...deps, release: { reload: deps.release.reload } },
    report,
  );
  assert.equal(report.purged, false);
  assert.equal(report.status, 'released');
  assert.equal(store.has(`pipeline/${RELEASED_KEY}`), true);
});

test('orchestrate runs the release step in every pass and reports a failure', async () => {
  const { deps } = fakeDeps({
    objects: { 'pipeline/data/current.json': current('v2') },
  });
  let reloads = 0;
  const summary = await orchestrate(
    {
      ...deps,
      release: {
        reload: async () => {
          reloads += 1;
          return [{ instance: 'a', masterVersion: 'v2' }];
        },
      },
    },
    settings,
  );
  assert.equal(reloads, 1);
  assert.deepEqual(summary.release, {
    instances: 1,
    masterVersion: 'v2',
    purged: false,
    status: 'released',
  });

  const { deps: failing } = fakeDeps({
    objects: { 'pipeline/data/current.json': current('v2') },
  });
  await assert.rejects(
    orchestrate(
      {
        ...failing,
        release: {
          reload: async () => {
            throw new Error('connection refused');
          },
        },
      },
      settings,
    ),
    (error: unknown) =>
      error instanceof OrchestrateError &&
      error.summary.release?.status === 'failed' &&
      error.summary.failures.includes('connection refused'),
  );
});

test('createApiReload posts to every ready address behind the Service', async () => {
  const paths: string[] = [];
  const kubernetes: KubernetesRequest = async (method, path) => {
    paths.push(`${method} ${path}`);
    return {
      body: {
        items: [
          {
            endpoints: [
              { addresses: ['10.42.0.7'], conditions: { ready: true } },
              { addresses: ['10.42.0.9'], conditions: { ready: false } },
              { addresses: ['10.42.0.8'] },
            ],
            ports: [{ name: 'http', port: 3000 }],
          },
        ],
      },
      status: 200,
    };
  };
  const posted: string[] = [];
  const reload = createApiReload({
    fetch: (async (url: string, init: RequestInit) => {
      posted.push(`${init.method} ${url}`);
      return Response.json({ changed: true, masterVersion: 'v2' });
    }) as typeof fetch,
    kubernetes,
    namespace: 'holodori',
    service: 'api',
  });
  assert.deepEqual(await reload(), [
    { instance: '10.42.0.7:3000', masterVersion: 'v2' },
    { instance: '10.42.0.8:3000', masterVersion: 'v2' },
  ]);
  assert.deepEqual(paths, [
    'GET /apis/discovery.k8s.io/v1/namespaces/holodori/endpointslices?labelSelector=kubernetes.io%2Fservice-name%3Dapi',
  ]);
  assert.deepEqual(posted, [
    'POST http://10.42.0.7:3000/internal/reload',
    'POST http://10.42.0.8:3000/internal/reload',
  ]);
});

test('createApiReload fails when the endpoints cannot be listed', async () => {
  const reload = createApiReload({
    fetch: globalThis.fetch,
    kubernetes: async () => ({ body: { message: 'forbidden' }, status: 403 }),
    namespace: 'holodori',
    service: 'api',
  });
  await assert.rejects(reload(), /HTTP 403/);
});

test('createCloudflarePurge purges by tag and reports what Cloudflare refused', async () => {
  const requests: { body: unknown; headers: unknown; url: string }[] = [];
  let answer: Response = Response.json({ errors: [], success: true });
  const purge = createCloudflarePurge({
    fetch: (async (url: string, init: RequestInit) => {
      requests.push({
        body: JSON.parse(String(init.body)),
        headers: init.headers,
        url,
      });
      return answer;
    }) as typeof fetch,
    tags: ['holodori-latest'],
    token: 'secret-token',
    zoneId: '0123456789abcdef0123456789abcdef',
  });
  await purge();
  assert.deepEqual(requests[0], {
    body: { tags: ['holodori-latest'] },
    headers: {
      authorization: 'Bearer secret-token',
      'content-type': 'application/json',
    },
    url: 'https://api.cloudflare.com/client/v4/zones/0123456789abcdef0123456789abcdef/purge_cache',
  });

  answer = Response.json(
    {
      errors: [{ code: 10000, message: 'Authentication error' }],
      success: false,
    },
    { status: 403 },
  );
  await assert.rejects(
    purge(),
    (error: unknown) =>
      error instanceof Error &&
      error.message ===
        'release: the Cloudflare purge failed (HTTP 403: Authentication error)' &&
      !error.message.includes('secret-token'),
  );
});

test('createCloudflareObjectPurge purges the public URLs in batches and stops at a refusal', async () => {
  const batches: string[][] = [];
  let answer = () => Response.json({ errors: [], success: true });
  const purge = createCloudflareObjectPurge({
    base: 'https://assets.example/',
    fetch: (async (_url: string, init: RequestInit) => {
      batches.push(
        (JSON.parse(String(init.body)) as { files: string[] }).files,
      );
      return answer();
    }) as typeof fetch,
    token: 'secret-token',
    zoneId: '0123456789abcdef0123456789abcdef',
  });
  const keys = Array.from({ length: 31 }, (_, index) => `objects/${index}`);
  await purge(keys);
  assert.deepEqual(
    batches.map((batch) => batch.length),
    [30, 1],
  );
  assert.equal(batches[1]![0], 'https://assets.example/objects/30');
  answer = () => Response.json({ errors: [], success: false }, { status: 429 });
  await assert.rejects(purge(keys), /HTTP 429/);
  assert.equal(batches.length, 3);
});
