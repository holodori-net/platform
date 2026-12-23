import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  MAX_ZOOM,
  MIN_ZOOM,
  pinchZoom,
  stepZoom,
  WheelSteps,
} from '../app/utils/chart-zoom.ts';

test('a step goes to the next stop, also from between two', () => {
  assert.equal(stepZoom(1, 1), 1.25);
  assert.equal(stepZoom(1, -1), 0.75);
  assert.equal(stepZoom(1.37, 1), 1.5);
  assert.equal(stepZoom(1.37, -1), 1.25);
  assert.equal(stepZoom(MAX_ZOOM, 1), MAX_ZOOM);
  assert.equal(stepZoom(MIN_ZOOM, -1), MIN_ZOOM);
});

test('a pinch stays in range and settles at the usual height', () => {
  assert.equal(pinchZoom(1.374), 1.37);
  assert.equal(pinchZoom(1.03), 1);
  assert.equal(pinchZoom(9), MAX_ZOOM);
  assert.equal(pinchZoom(0.1), MIN_ZOOM);
});

test('a wheel notch is one step, a trackpad pinch adds up to one', () => {
  const wheel = new WheelSteps();
  assert.equal(wheel.add(-100, 0), 1);
  assert.equal(wheel.add(100, 50), -1);
  assert.deepEqual(
    [100, 110, 120, 130].map((at) => wheel.add(-4, at)),
    [0, 0, 1, 0],
  );
  // A pause starts over.
  assert.equal(wheel.add(-9, 1000), 0);
});
