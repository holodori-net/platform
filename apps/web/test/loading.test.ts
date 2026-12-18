import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createLoading, type LoadingView } from '../app/utils/loading.ts';

/** A controller on a fake clock, with every view it reported. */
function setup() {
  let now = 0;
  let next = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const views: LoadingView[] = [];
  const loading = createLoading({
    clearTimeout: (handle) => timers.delete(handle as unknown as number),
    now: () => now,
    onChange: (view) => views.push(view),
    setTimeout: (run, ms) => {
      timers.set(++next, { at: now + ms, run });
      return next as unknown as ReturnType<typeof setTimeout>;
    },
  });
  /** Moves the clock, running the timers that fall due in order. */
  function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, timer]) => timer.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].run();
    }
    now = end;
  }
  const last = () => views.at(-1) ?? { skeleton: false, timedOut: false };
  return { advance, last, loading, timers, views };
}

test('data within 150ms never shows the skeleton', () => {
  const { advance, loading, views } = setup();
  loading.start();
  advance(149);
  loading.done();
  advance(1000);
  assert.deepEqual(views, []);
});

test('the skeleton shows after 150ms and stays at least 300ms', () => {
  const { advance, last, loading } = setup();
  loading.start();
  advance(150);
  assert.equal(last().skeleton, true);
  advance(50);
  loading.done();
  assert.equal(last().skeleton, true);
  advance(249);
  assert.equal(last().skeleton, true);
  advance(1);
  assert.equal(last().skeleton, false);
});

test('a skeleton shown long enough goes as the data comes', () => {
  const { advance, last, loading } = setup();
  loading.start();
  advance(800);
  loading.done();
  assert.equal(last().skeleton, false);
});

test('after 10s the wait times out and the skeleton goes', () => {
  const { advance, last, loading } = setup();
  loading.start();
  advance(9999);
  assert.deepEqual(last(), { skeleton: true, timedOut: false });
  advance(1);
  assert.deepEqual(last(), { skeleton: false, timedOut: true });
});

test('a retry waits afresh and clears the timeout', () => {
  const { advance, last, loading } = setup();
  loading.start();
  advance(10_000);
  loading.start();
  assert.equal(last().timedOut, false);
  advance(150);
  assert.equal(last().skeleton, true);
});

test('dispose stops every timer', () => {
  const { loading, timers } = setup();
  loading.start();
  loading.dispose();
  assert.equal(timers.size, 0);
});

test('a page opened without its data shows the skeleton at once', () => {
  const { advance, last, loading } = setup();
  loading.start({ atOnce: true });
  assert.equal(last().skeleton, true);
  advance(20);
  // No minimum time on screen: it was there from the first frame.
  loading.done();
  assert.equal(last().skeleton, false);
});

test('a page opened without its data still times out', () => {
  const { advance, last, loading } = setup();
  loading.start({ atOnce: true });
  advance(10_000);
  assert.deepEqual(last(), { skeleton: false, timedOut: true });
});
