import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  containerCleanupReason,
  defaultCleanupPolicy,
  diskExpired,
} from '../src/cleanup.ts';
import {
  containerSchema,
  containerState,
  createHangarClient,
  diskSchema,
  HangarError,
} from '../src/hangar.ts';
import { container, fakeHangar } from './fixtures/fakes.ts';

const state = (value: unknown) => containerState(containerSchema.parse(value));

test('container status: running, exited with its code, and pending', () => {
  assert.deepEqual(state(container('a', 'running')), { state: 'running' });
  assert.deepEqual(state(container('a', { exitCode: 0 })), {
    exitCode: 0,
    state: 'exited',
  });
  assert.deepEqual(state(container('a', { exitCode: 137 })), {
    exitCode: 137,
    state: 'exited',
  });
  assert.deepEqual(state(container('a', 'pulling')), {
    reason: 'Pulling',
    state: 'pending',
  });
});

test('container status: no conditions is pending; an exit without a code has none', () => {
  assert.deepEqual(state({ metadata: { name: 'a' } }), {
    reason: 'unknown',
    state: 'pending',
  });
  assert.deepEqual(
    state({
      metadata: { name: 'a' },
      status: {
        conditions: [
          {
            message: 'stopped',
            reason: 'Exited',
            status: 'CONDITION_STATUS_FALSE',
            type: 'Ready',
          },
        ],
      },
    }),
    { exitCode: undefined, state: 'exited' },
  );
});

test('null metadata fields read as absent', () => {
  const metadata = { annotations: null, createTime: null, name: 'dev-x' };
  const parsed = containerSchema.parse({
    metadata,
    status: {
      conditions: [
        {
          lastTransitionTime: null,
          message: 'exit code 1',
          reason: 'Exited',
          status: 'CONDITION_STATUS_FALSE',
          type: 'Ready',
        },
      ],
    },
  });
  assert.deepEqual(parsed.metadata, {
    annotations: {},
    createTime: undefined,
    name: 'dev-x',
  });
  assert.equal(parsed.status.conditions[0]!.lastTransitionTime, undefined);
  const disk = diskSchema.parse({ metadata });
  assert.deepEqual(disk.metadata, parsed.metadata);
  // With neither an expiry nor a creation time, a dev object is kept, as
  // when the fields are absent.
  const context = {
    current: new Set<string>(),
    keep: new Set<string>(),
    now: new Date('2030-01-01T00:00:00Z'),
    policy: defaultCleanupPolicy,
  };
  assert.equal(containerCleanupReason(parsed, context), undefined);
  assert.equal(diskExpired(disk, new Set(), context), false);
  const absent = containerSchema.parse({ metadata: { name: 'dev-x' } });
  assert.deepEqual(absent.metadata.annotations, parsed.metadata.annotations);
  assert.equal(absent.metadata.createTime, parsed.metadata.createTime);
  // A stale failed job without times is kept too.
  const job = containerSchema.parse({
    metadata: { annotations: null, createTime: null, name: 'master-1' },
    status: parsed.status,
  });
  assert.equal(containerCleanupReason(job, context), undefined);
});

test('container status rejects objects without a name', () => {
  assert.throws(() => containerSchema.parse({ metadata: {} }));
  assert.throws(() => containerSchema.parse('nope'));
});

test('client: get returns undefined for a missing container', async () => {
  const hangar = fakeHangar([container('contract-1', 'running')]);
  assert.equal(await hangar.client.get('contract-2'), undefined);
  assert.equal(
    (await hangar.client.get('contract-1'))?.metadata.name,
    'contract-1',
  );
  assert.deepEqual(hangar.calls[0]?.args, [
    '-p',
    'example-project',
    'get',
    'ct',
    'contract-2',
    '-o',
    'json',
  ]);
});

test('client: other get failures propagate', async () => {
  const client = createHangarClient(
    {
      hangar: async () => {
        throw new HangarError('boom', 2, 'error: unauthenticated\n');
      },
    },
    { project: 'p' },
  );
  await assert.rejects(client.get('x'), /boom/);
});

test('client: list reads items, create applies JSON with --create-only, delete deletes', async () => {
  const hangar = fakeHangar([container('garage', 'running')]);
  assert.deepEqual(
    (await hangar.client.list()).map((c) => c.metadata.name),
    ['garage'],
  );
  await hangar.client.create({
    apiVersion: 'compute.hangarlab.cloud/v1alpha1',
    kind: 'Container',
    metadata: { name: 'contract-1', project: 'example-project' },
    spec: {
      args: [],
      env: [],
      image: 'i',
      resources: { cpu: '1', disk: '1Gi', memory: '1Gi' },
      restartPolicy: 'RESTART_POLICY_NEVER',
      volumes: [],
    },
  });
  await assert.rejects(
    hangar.client.create(hangar.applied[0] as never),
    HangarError,
  );
  await hangar.client.delete('contract-1');
  assert.deepEqual(
    hangar.calls.map((c) => c.args.slice(2).join(' ')),
    [
      'get ct -o json',
      'apply --create-only -f -',
      'apply --create-only -f -',
      'delete ct contract-1',
    ],
  );
  assert.deepEqual([...hangar.containers.keys()], ['garage']);
});
