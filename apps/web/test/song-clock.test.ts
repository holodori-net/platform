import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ShownPosition, SongAnchor } from '../app/utils/song-clock.ts';

test('the anchor finds the offset of two clocks that move in blocks', () => {
  const anchor = new SongAnchor();
  assert.equal(anchor.offset, null);
  // The song's sample 0 is mixed at context time 3. The context jumps by a
  // block of 80 ms; the song's time runs evenly from the block's start.
  for (let ms = 0; ms < 2000; ms += 17) {
    const block = Math.floor(ms / 80) * 80;
    anchor.read(ms / 1000, 3 + (block + 80) / 1000, 1);
  }
  assert.ok(Math.abs(anchor.offset! - 3) < 0.017, `${anchor.offset}`);
  anchor.reset();
  assert.equal(anchor.offset, null);
});

test('the anchor ignores a song that stands still and follows a stall', () => {
  const anchor = new SongAnchor();
  anchor.read(10, 5, 1);
  anchor.read(10, 6, 1);
  assert.equal(anchor.offset, null);
  for (let i = 1; i <= 100; i++) anchor.read(10 + i / 100, 6 + i / 100, 1);
  assert.ok(Math.abs(anchor.offset! + 4) < 1e-9);
  // One second of silence in between: right again within half a second.
  for (let i = 1; i <= 60; i++) anchor.read(11 + i / 100, 8 + i / 100, 1);
  assert.ok(Math.abs(anchor.offset! + 3) < 1e-9);
});

/** Drives the shown position at 60 fps over what the browser reports. */
function drive(read: (t: number) => number, seconds: number, rate = 1) {
  const position = new ShownPosition();
  const out: { shown: number; t: number }[] = [];
  for (let i = 0; i <= seconds * 60; i++) {
    const t = i / 60;
    out.push({ shown: position.tick(100 + t, read(t), rate), t });
  }
  return out;
}

test('a growing output delay never moves the position back', () => {
  // As measured on a phone with Bluetooth headphones: the reported time is
  // held whenever the delay the device reports grows.
  const delays = [
    [0, 0],
    [0.65, 0.17],
    [1.02, 0.51],
    [1.2, 0.63],
  ];
  let held = 0;
  const read = (t: number) => {
    const delay = delays.findLast(([from]) => from! <= t)![1]!;
    held = Math.max(held, t - delay);
    return held;
  };
  const out = drive(read, 5);
  for (let i = 1; i < out.length; i++)
    assert.ok(out[i]!.shown >= out[i - 1]!.shown, `back at ${out[i]!.t}`);
  for (const { shown, t } of out.filter((one) => one.t > 3))
    assert.ok(Math.abs(shown - (t - 0.63)) < 0.02, `${t}: ${shown}`);
});

test('a position reported four times a second is shown evenly', () => {
  for (const rate of [1, 0.25]) {
    const out = drive((t) => (Math.floor(t * 4) / 4) * rate, 4, rate);
    for (let i = 61; i < out.length; i++) {
      const step = (out[i]!.shown - out[i - 1]!.shown) / rate;
      assert.ok(step > 0.01 && step < 0.024, `${step}`);
    }
    const end = out.at(-1)!;
    assert.ok(Math.abs(end.shown / rate - end.t) < 0.05);
  }
});

test('a song that has not started yet is not carried on', () => {
  for (const { shown } of drive(() => 30, 1)) assert.equal(shown, 30);
});

test('a seek and a large jump are followed at once', () => {
  const position = new ShownPosition();
  position.tick(1, 10, 1);
  assert.equal(position.tick(1.016, 40, 1), 40);
  position.reset();
  assert.equal(position.tick(1.032, 39.8, 1), 39.8);
});
