import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  followOffset,
  type FollowView,
  SmoothFollow,
} from '../app/utils/chart-follow.ts';

const VIEW = 440;
const TRACK = 650;
const JUMP = 24;

/** Plays one column over a small phone's view; `page` is the scroll (px). */
function playColumn(page: number, move: SmoothFollow, seconds = 10) {
  const out: { line: number; page: number }[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    const view: FollowView = {
      bottom: VIEW,
      line: TRACK - (i / 60) * 65 - page,
      top: 0,
      trackBottom: TRACK - page,
      trackTop: -page,
    };
    page = move.next(page + followOffset(view), page, 1 / 60, JUMP);
    out.push({ line: TRACK - (i / 60) * 65 - page, page });
  }
  return out;
}

test('the playhead stays in the middle at its own speed', () => {
  const out = playColumn(TRACK - VIEW / 2, new SmoothFollow());
  for (const { line } of out)
    assert.ok(Math.abs(line - VIEW / 2) < 0.01, `${line}`);
});

test('the next column: down to its bottom without a jerk', () => {
  const move = new SmoothFollow();
  const page = playColumn(TRACK - VIEW / 2, move).at(-1)!.page;
  const out = playColumn(page, move, 2);
  // It starts gently, is there within a second and never goes past.
  assert.ok(out[0]!.page - page < 20, `${out[0]!.page - page}`);
  assert.ok(Math.abs(out[60]!.line - VIEW / 2) < 2, `${out[60]!.line}`);
  for (const { line } of out) assert.ok(line > VIEW / 2 - 0.01, `${line}`);
});

test('zooming on the playhead moves it nowhere', () => {
  const move = new SmoothFollow();
  move.next(500, 500, 1 / 60, JUMP);
  // The zoom already moved the page to where the playhead is held.
  assert.equal(move.next(900, 900, 1 / 60, JUMP), 900);
});

test('a chart out of view does not pull the page back, unless asked', () => {
  const above = { bottom: 500, top: 0, trackBottom: 60, trackTop: -590 };
  assert.equal(followOffset({ ...above, line: -200 }), 0);
  assert.ok(followOffset({ ...above, line: -200 }, true) < 0);
});
