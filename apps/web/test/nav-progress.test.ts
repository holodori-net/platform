import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createNavProgress,
  type NavProgressPhase,
} from '../app/utils/nav-progress.ts';

/** A controller on a fake clock, with every phase it reported. */
function setup() {
  let now = 0;
  let next = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const phases: NavProgressPhase[] = [];
  const progress = createNavProgress({
    clearTimeout: (handle) => timers.delete(handle as unknown as number),
    onChange: (phase) => phases.push(phase),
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
  return { advance, phases, progress, timers };
}

test('a navigation that ends within 150ms shows nothing', () => {
  const { advance, phases, progress, timers } = setup();
  progress.start();
  advance(149);
  progress.end();
  advance(1000);
  assert.deepEqual(phases, []);
  assert.equal(timers.size, 0);
});

test('a slow navigation shows the bar after 150ms, then fills and fades', () => {
  const { advance, phases, progress } = setup();
  progress.start();
  advance(150);
  assert.deepEqual(phases, ['waiting']);
  advance(5000);
  progress.end();
  assert.deepEqual(phases, ['waiting', 'done']);
  advance(349);
  assert.deepEqual(phases, ['waiting', 'done']);
  advance(1);
  assert.deepEqual(phases, ['waiting', 'done', 'idle']);
});

test('a new navigation while one waits keeps the bar up', () => {
  const { advance, phases, progress } = setup();
  progress.start();
  advance(200);
  progress.start();
  advance(1000);
  assert.deepEqual(phases, ['waiting']);
  progress.end();
  advance(350);
  assert.deepEqual(phases, ['waiting', 'done', 'idle']);
});

test('a navigation while the bar fades starts it over', () => {
  const { advance, phases, progress } = setup();
  progress.start();
  advance(150);
  progress.end();
  advance(100);
  progress.start();
  assert.deepEqual(phases, ['waiting', 'done', 'idle']);
  advance(150);
  assert.deepEqual(phases, ['waiting', 'done', 'idle', 'waiting']);
});

test('ending with no navigation does nothing', () => {
  const { advance, phases, progress } = setup();
  progress.end();
  advance(1000);
  assert.deepEqual(phases, []);
});
