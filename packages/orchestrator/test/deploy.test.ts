import assert from 'node:assert/strict';
import { test } from 'node:test';

import { deployContainer, manifestAnnotation } from '../src/deploy.ts';
import { HangarError, type HangarRun } from '../src/hangar.ts';

const project = 'example-project';

const manifest = (image: string) => ({
  apiVersion: 'compute.hangarlab.cloud/v1alpha1',
  kind: 'Container',
  metadata: { name: 'holodori-render', project },
  spec: {
    args: ['dist/server.js'],
    image,
    restartPolicy: 'RESTART_POLICY_ALWAYS',
  },
});

const live = (
  image: string,
  annotations: Record<string, string> | null,
  ready: { reason: string; since: string; status: boolean },
) => ({
  metadata: { annotations, name: 'holodori-render', project },
  spec: { image },
  status: {
    conditions: [
      {
        lastTransitionTime: ready.since,
        reason: ready.reason,
        status: ready.status
          ? 'CONDITION_STATUS_TRUE'
          : 'CONDITION_STATUS_FALSE',
        type: 'Ready',
      },
    ],
  },
});

/**
 * A Hangar project with one container; `after` gives what `get` prints on
 * each poll after an apply.
 */
function fakeHangar(before: unknown, after: unknown[] = []) {
  const applied: { metadata: { annotations: Record<string, string> } }[] = [];
  let polls = 0;
  const run: HangarRun = async (args, stdin) => {
    assert.deepEqual(args.slice(0, 2), ['-p', project]);
    const rest = args.slice(2).join(' ');
    if (rest === 'get ct holodori-render -o json') {
      const current =
        applied.length === 0 ? before : (after[polls++] ?? after.at(-1));
      if (!current)
        throw new HangarError('missing', 3, 'error: not_found: no object\n');
      return { stdout: JSON.stringify(current) };
    }
    if (rest === 'apply -f -') {
      applied.push(JSON.parse(stdin ?? ''));
      return { stdout: '' };
    }
    throw new Error(`unexpected hangar call: ${rest}`);
  };
  return { applied, run };
}

function deps(run: HangarRun) {
  let clock = Date.parse('2026-12-18T00:00:00Z');
  return {
    hangar: run,
    log: () => {},
    now: () => new Date(clock),
    sleep: async (ms: number) => {
      clock += ms;
    },
  };
}

test('applies a changed manifest with its hash and waits until the container runs it', async () => {
  const hangar = fakeHangar(
    live('render:old', null, {
      reason: 'Running',
      since: '2026-12-17T00:00:00Z',
      status: true,
    }),
    [
      live(
        'render:new',
        {},
        {
          reason: 'Pulling',
          since: '2026-12-18T00:00:05Z',
          status: false,
        },
      ),
      live(
        'render:new',
        {},
        {
          reason: 'Running',
          since: '2026-12-18T00:00:15Z',
          status: true,
        },
      ),
    ],
  );
  const result = await deployContainer(deps(hangar.run), {
    manifestText: JSON.stringify(manifest('render:new')),
    project,
  });
  assert.deepEqual(result, {
    image: 'render:new',
    name: 'holodori-render',
    status: 'applied',
  });
  assert.equal(hangar.applied.length, 1);
  assert.match(
    hangar.applied[0]?.metadata.annotations[manifestAnnotation] ?? '',
    /^[0-9a-f]{64}$/,
  );
});

test('leaves a container alone that already runs the same manifest', async () => {
  const first = fakeHangar(undefined, [
    live('render:new', null, {
      reason: 'Running',
      since: '2026-12-18T00:00:15Z',
      status: true,
    }),
  ]);
  await deployContainer(deps(first.run), {
    manifestText: JSON.stringify(manifest('render:new')),
    project,
  });
  const annotations = first.applied[0]?.metadata.annotations ?? {};

  const second = fakeHangar(
    live('render:new', annotations, {
      reason: 'Running',
      since: '2026-12-18T00:00:15Z',
      status: true,
    }),
  );
  // Key order does not change the hash.
  const reordered = Object.fromEntries(
    Object.entries(manifest('render:new')).reverse(),
  );
  assert.deepEqual(
    await deployContainer(deps(second.run), {
      manifestText: JSON.stringify(reordered),
      project,
    }),
    { image: 'render:new', name: 'holodori-render', status: 'unchanged' },
  );
  assert.equal(second.applied.length, 0);
});

test('accepts an update in place once the container stays running', async () => {
  const running = live('render:new', null, {
    reason: 'Running',
    since: '2026-12-17T00:00:00Z',
    status: true,
  });
  const hangar = fakeHangar(running, [running]);
  const result = await deployContainer(deps(hangar.run), {
    manifestText: JSON.stringify(manifest('render:new')),
    project,
  });
  assert.equal(result.status, 'applied');
});

test('fails when the container exits or never runs the new image', async () => {
  const exited = fakeHangar(undefined, [
    {
      ...live(
        'render:new',
        {},
        {
          reason: 'Exited',
          since: '2026-12-18T00:00:10Z',
          status: false,
        },
      ),
    },
  ]);
  await assert.rejects(
    deployContainer(deps(exited.run), {
      manifestText: JSON.stringify(manifest('render:new')),
      project,
    }),
    /holodori-render exited after the apply/,
  );

  const stuck = fakeHangar(undefined, [
    live(
      'render:new',
      {},
      {
        reason: 'Pulling',
        since: '2026-12-18T00:00:10Z',
        status: false,
      },
    ),
  ]);
  await assert.rejects(
    deployContainer(deps(stuck.run), {
      manifestText: JSON.stringify(manifest('render:new')),
      project,
      timeoutMs: 60_000,
    }),
    /did not run its new manifest within 60 s \(Pulling\)/,
  );
});

test('refuses a manifest of another project or another kind', async () => {
  const hangar = fakeHangar(undefined);
  await assert.rejects(
    deployContainer(deps(hangar.run), {
      manifestText: JSON.stringify({
        ...manifest('render:new'),
        metadata: { name: 'holodori-render', project: 'other' },
      }),
      project,
    }),
    /another project/,
  );
  await assert.rejects(
    deployContainer(deps(hangar.run), {
      manifestText: JSON.stringify({ ...manifest('x'), kind: 'Disk' }),
      project,
    }),
  );
  await assert.rejects(
    deployContainer(deps(hangar.run), {
      manifestText: 'kind: Container',
      project,
    }),
    /not JSON/,
  );
});
