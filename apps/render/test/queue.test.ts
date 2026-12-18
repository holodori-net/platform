import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { createQueue, QueueFullError } from '../src/queue.ts';

/** A job that finishes when `release()` is called. */
function gate() {
  let release!: () => void;
  const done = new Promise<void>((resolve) => (release = resolve));
  return { job: () => done, release };
}

test('runs as many jobs as there are slots and lines up the rest', async () => {
  const queue = createQueue({ concurrency: 2, maxWaiting: 8, maxWaitMs: 1000 });
  const gates = [gate(), gate(), gate()];
  const runs = gates.map((entry) => queue.run(entry.job));
  assert.deepEqual(queue.stats(), { running: 2, waiting: 1 });
  gates[0]!.release();
  await runs[0];
  await sleep(0);
  assert.deepEqual(queue.stats(), { running: 2, waiting: 0 });
  gates[1]!.release();
  gates[2]!.release();
  await Promise.all(runs);
  assert.deepEqual(queue.stats(), { running: 0, waiting: 0 });
});

test('a full line refuses new work at once', async () => {
  const queue = createQueue({ concurrency: 1, maxWaiting: 1, maxWaitMs: 1000 });
  const busy = gate();
  const first = queue.run(busy.job);
  const second = queue.run(async () => 'second');
  await assert.rejects(
    queue.run(async () => 'third'),
    QueueFullError,
  );
  busy.release();
  await first;
  assert.equal(await second, 'second');
});

test('a request that waits too long gives up', async () => {
  const queue = createQueue({ concurrency: 1, maxWaiting: 4, maxWaitMs: 10 });
  const busy = gate();
  const first = queue.run(busy.job);
  await assert.rejects(
    queue.run(async () => 'late'),
    /Waited too long/,
  );
  assert.equal(queue.stats().waiting, 0);
  busy.release();
  await first;
});

test('link previews go before downloads', async () => {
  const queue = createQueue({ concurrency: 1, maxWaiting: 4, maxWaitMs: 1000 });
  const busy = gate();
  const order: string[] = [];
  const first = queue.run(busy.job);
  const download = queue.run(async () => void order.push('download'), {
    priority: 'download',
  });
  const preview = queue.run(async () => void order.push('preview'));
  busy.release();
  await Promise.all([first, download, preview]);
  assert.deepEqual(order, ['preview', 'download']);
});

test('a request whose client left leaves the line', async () => {
  const queue = createQueue({ concurrency: 1, maxWaiting: 4, maxWaitMs: 1000 });
  const busy = gate();
  const first = queue.run(busy.job);
  const controller = new AbortController();
  let ran = false;
  const waiting = queue.run(async () => void (ran = true), {
    signal: controller.signal,
  });
  controller.abort(new Error('client left'));
  await assert.rejects(waiting, /client left/);
  assert.equal(queue.stats().waiting, 0);
  busy.release();
  await first;
  assert.equal(ran, false);
});
