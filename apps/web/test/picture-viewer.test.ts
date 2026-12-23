import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clampZoom,
  fitPicture,
  maxScale,
  noZoom,
  zoomAt,
} from '../app/utils/picture-viewer.ts';

const space = { height: 756, width: 1296, x: 72, y: 64 };
const view = { height: 900, width: 1440 };
const room = { height: 1152, width: 2048 };

test('a picture fills the space, whole and in the middle', () => {
  assert.deepEqual(fitPicture(room, space), {
    height: 729,
    width: 1296,
    x: 72,
    y: 77.5,
  });
});

test('a small picture grows to twice its size at most', () => {
  const small = { height: 100, width: 100 };
  assert.equal(fitPicture(small, space).width, 200);
  assert.equal(fitPicture(small, space, false).width, 756);
});

test('zooming goes to the original or twice the fitted size', () => {
  assert.equal(
    maxScale({ height: 4608, width: 8192 }, fitPicture(room, space)),
    8192 / 1296,
  );
  assert.equal(maxScale(room, fitPicture(room, space)), 2);
});

test('zooming keeps what is under the pointer there', () => {
  const fitted = fitPicture(room, space);
  const point = { x: 200, y: 300 };
  const to = zoomAt(noZoom, 2, point, fitted);
  const left = (scale: number, x: number) =>
    fitted.x + fitted.width / 2 + x - (fitted.width * scale) / 2;
  assert.equal(
    (point.x - left(2, to.x)) / (fitted.width * 2),
    (point.x - left(1, 0)) / fitted.width,
  );
});

test('a zoomed picture keeps to the edges of the window', () => {
  const fitted = fitPicture(room, space);
  const far = clampZoom({ scale: 2, x: 9999, y: -9999 }, fitted, view);
  assert.equal(fitted.x + fitted.width / 2 + far.x - fitted.width, 0);
  assert.equal(fitted.y + fitted.height / 2 + far.y + fitted.height, 900);
  // Shorter than the window along a side, it stays in the middle there.
  const flat = clampZoom({ scale: 1.1, x: 0, y: 500 }, fitted, view);
  assert.equal(fitted.y + fitted.height / 2 + flat.y, 450);
  assert.deepEqual(clampZoom({ scale: 1, x: 5, y: 5 }, fitted, view), noZoom);
});
