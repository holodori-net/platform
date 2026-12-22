import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  followOffset,
  type FollowView,
  SmoothMove,
} from '../app/utils/chart-follow.ts';

const VIEW = 440;
const TRACK = 650;

/** Plays one column over a small phone's view; `page` is the scroll (px). */
function playColumn(page: number, move: SmoothMove, seconds = 10) {
  const out: { line: number; page: number }[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    const view: FollowView = {
      bottom: VIEW,
      line: TRACK - (i / 60) * 65 - page,
      top: 0,
      trackBottom: TRACK - page,
      trackTop: -page,
    };
    page += move.step(followOffset(view), 1 / 60);
    out.push({ line: view.line, page });
  }
  return out;
}

test('the page rests, then climbs with the playhead at one height', () => {
  const start = TRACK - VIEW + 8;
  const out = playColumn(start, new SmoothMove());
  // 1 s in, the playhead is still below the holding height.
  assert.ok(Math.abs(out[60]!.page - start) < 0.01);
  const held = out.slice(190, 330).map((one) => one.line);
  assert.ok(Math.max(...held) - Math.min(...held) < 1, `${held[0]}`);
  // At the end the track's top shows and the page rests again.
  assert.ok(Math.abs(out.at(-1)!.page + 8) < 0.5);
  // Never a jump: at most a little over the playhead's own speed.
  for (let i = 1; i < out.length; i++)
    assert.ok(Math.abs(out[i]!.page - out[i - 1]!.page) < 1.3);
});

test('the next column: down to the bottom of the track without a jerk', () => {
  const move = new SmoothMove();
  playColumn(TRACK - VIEW + 8, move);
  const out = playColumn(-8, move, 2);
  assert.ok(out[0]!.page + 8 < 5);
  assert.ok(Math.abs(out[60]!.page - (TRACK - VIEW + 8)) < 1);
  // Not past it either.
  assert.ok(Math.max(...out.map((one) => one.page)) < TRACK - VIEW + 9);
});

test('a track that fits stays still, or is brought into view', () => {
  const fits = { bottom: 800, top: 0, trackBottom: 700, trackTop: 50 };
  for (const line of [700, 400, 50])
    assert.equal(followOffset({ ...fits, line }), 0);
  const low = { bottom: 800, line: 900, top: 0 };
  assert.equal(followOffset({ ...low, trackBottom: 900, trackTop: 250 }), 100);
});

test('a chart out of view does not pull the page back, unless asked', () => {
  const above = { bottom: 500, top: 0, trackBottom: 60, trackTop: -590 };
  assert.equal(followOffset({ ...above, line: -200 }), 0);
  assert.ok(followOffset({ ...above, line: -200 }, true) < 0);
});
