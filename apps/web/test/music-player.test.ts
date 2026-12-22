import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createMusicPlayer,
  LOAD_TIMEOUT_MS,
  type PlayerAudio,
  type PlayerGraph,
  playerRates,
  type PlayerState,
} from '../app/utils/music-player.ts';

/** An audio element that plays on demand, with its events fired by hand. */
class FakeAudio implements PlayerAudio {
  currentTime = 0;
  duration = NaN;
  error: unknown = null;
  listeners = new Map<string, (() => void)[]>();
  loads = 0;
  muted = false;
  paused = true;
  playbackRate = 1;
  playResult: () => Promise<void> = () => Promise.resolve();
  preload = 'auto';
  preservesPitch = false;
  readyState = 0;
  src = '';
  volume = 1;
  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  fire(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
  load() {
    this.loads += 1;
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.fire('pause');
  }
  play() {
    this.paused = false;
    return this.playResult();
  }
  removeAttribute(name: string) {
    if (name === 'src') this.src = '';
  }
}

/** A context whose clocks are set by hand; `delay` is the way to the ear. */
class FakeGraph {
  closed = false;
  delay = 0;
  time = 0;
  readonly graph: PlayerGraph = {
    close: () => (this.closed = true),
    context: {} as AudioContext,
    heard: () => this.time - this.delay,
    now: () => this.time,
    resume: () => {},
  };
}

function setup(graph?: FakeGraph) {
  const audios: FakeAudio[] = [];
  const timers = new Map<number, () => void>();
  let next = 0;
  let last: PlayerState | undefined;
  const player = createMusicPlayer({
    clearTimeout: (handle) => timers.delete(handle as unknown as number),
    createAudio: () => {
      const audio = new FakeAudio();
      audios.push(audio);
      return audio;
    },
    createGraph: () => graph?.graph ?? null,
    onChange: (state) => (last = state),
    setTimeout: (run) => {
      timers.set(++next, run);
      return next as unknown as ReturnType<typeof setTimeout>;
    },
  });
  const runTimers = () => {
    const due = [...timers.values()];
    timers.clear();
    for (const run of due) run();
  };
  return {
    audio: () => audios[0]!,
    audios,
    last: () => last!,
    player,
    runTimers,
    timers,
  };
}

test('load waits for play before fetching anything', () => {
  const { audio, last, player } = setup();
  player.load('a.flac', { musicId: 'm0001', owner: 'chorus' });
  assert.equal(audio().src, 'a.flac');
  assert.equal(audio().preload, 'none');
  assert.equal(last().owner, 'chorus');
  assert.equal(last().playing, false);
});

test('one element: a new song stops the one before', async () => {
  const { audio, audios, last, player } = setup();
  player.load('a.flac', { musicId: 'm0001', owner: 'chorus' });
  await player.play();
  assert.equal(audio().paused, false);
  player.load('b.flac', { musicId: 'm0002', owner: 'chart' });
  assert.equal(audios.length, 1);
  assert.equal(audio().paused, true);
  assert.equal(audio().src, 'b.flac');
  assert.deepEqual(
    [last().musicId, last().owner, last().playing],
    ['m0002', 'chart', false],
  );
});

test('loading the current source again keeps its position', async () => {
  const { audio, last, player } = setup();
  player.load('a.flac', { owner: 'chorus' });
  await player.play({ at: 30 });
  player.load('a.flac', { owner: 'chart' });
  assert.equal(audio().currentTime, 30);
  assert.equal(audio().paused, false);
  assert.equal(last().owner, 'chart');
});

test('play from a time and pause at the end of the range', async () => {
  const { audio, last, player } = setup();
  player.load('a.flac');
  await player.play({ at: 40, end: 55 });
  assert.equal(audio().currentTime, 40);
  audio().currentTime = 54.9;
  audio().fire('timeupdate');
  assert.equal(last().playing, true);
  audio().currentTime = 55.1;
  audio().fire('timeupdate');
  assert.equal(audio().paused, true);
  assert.equal(last().playing, false);
});

test('rate survives a new source and keeps the pitch', async () => {
  const { audio, last, player } = setup();
  player.load('a.flac');
  player.setRate(0.75);
  player.load('b.flac');
  audio().playbackRate = 1; // a new source resets the element
  await player.play();
  assert.equal(audio().playbackRate, 0.75);
  assert.equal(audio().preservesPitch, true);
  assert.equal(last().rate, 0.75);
});

test('the slowest speed is a quarter', () => {
  assert.deepEqual([...playerRates], [1, 0.75, 0.5, 0.25]);
  const { audio, last, player } = setup();
  player.load('a.flac');
  player.setRate(0.25);
  assert.equal(audio().playbackRate, 0.25);
  assert.equal(last().rate, 0.25);
});

test('seek clamps to the song', () => {
  const { audio, last, player } = setup();
  player.load('a.flac');
  audio().duration = 120;
  audio().fire('durationchange');
  player.seek(500);
  assert.equal(last().currentTime, 120);
  player.seek(-3);
  assert.equal(last().currentTime, 0);
});

test('a failed load shows an error and retry plays from the same spot', async () => {
  const { audio, last, player } = setup();
  player.load('a.flac');
  await player.play({ at: 12 });
  audio().fire('error');
  assert.equal(last().error, true);
  assert.equal(last().playing, false);
  await player.retry();
  assert.equal(audio().loads, 1);
  assert.equal(audio().currentTime, 12);
  assert.equal(last().error, false);
});

test('a rejected play is an error, an aborted one is not', async () => {
  const { audio, last, player } = setup();
  player.load('a.flac');
  audio().playResult = () =>
    Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' }));
  await player.play();
  assert.equal(last().error, false);
  audio().playResult = () =>
    Promise.reject(Object.assign(new Error('x'), { name: 'NotSupported' }));
  await player.play();
  assert.equal(last().error, true);
  assert.equal(last().playing, false);
});

test(`loading longer than ${LOAD_TIMEOUT_MS} ms is an error`, async () => {
  const { audio, last, player, runTimers, timers } = setup();
  player.load('a.flac');
  audio().playResult = () => new Promise(() => {});
  void player.play();
  assert.equal(last().loading, true);
  assert.equal(timers.size, 1);
  runTimers();
  assert.equal(last().error, true);
  assert.equal(last().loading, false);
  assert.equal(audio().paused, true);
});

test('audio that starts in time clears the timeout', async () => {
  const { audio, last, player, timers } = setup();
  player.load('a.flac');
  await player.play();
  assert.equal(timers.size, 1);
  audio().fire('playing');
  assert.equal(last().loading, false);
  assert.equal(timers.size, 0);
});

test('a pause while loading ends the wait without an error', async () => {
  const { audio, last, player, timers } = setup();
  player.load('a.flac');
  audio().playResult = () => new Promise(() => {});
  void player.play();
  assert.equal(last().loading, true);
  assert.equal(last().playing, true);
  player.pause();
  assert.equal(last().loading, false);
  assert.equal(last().playing, false);
  assert.equal(timers.size, 0);
  assert.equal(last().error, false);
});

test('stop forgets the song but keeps rate and volume', async () => {
  const { audio, last, player } = setup();
  player.load('a.flac', { musicId: 'm0001' });
  player.setVolume(0.4);
  player.setRate(0.5);
  await player.play();
  player.stop();
  assert.equal(audio().paused, true);
  assert.equal(audio().src, '');
  assert.equal(last().src, null);
  assert.equal(last().musicId, null);
  assert.equal(last().volume, 0.4);
  assert.equal(last().rate, 0.5);
  audio().fire('error'); // emptying the source is not a failure
  assert.equal(last().error, false);
});

test('position reads the element between timeupdates', async () => {
  const { audio, last, player } = setup();
  assert.equal(player.position(), 0);
  player.load('a.flac');
  await player.play({ at: 10 });
  audio().currentTime = 10.37;
  assert.equal(last().currentTime, 10);
  assert.equal(player.position(), 10.37);
});

/** Runs the context and the audio in it for `seconds`, in 10 ms steps. */
function run(graph: FakeGraph, audio: FakeAudio, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 100); i++) {
    graph.time += 0.01;
    audio.currentTime += 0.01 * audio.playbackRate;
    audio.fire('timeupdate');
  }
}

test('in a context, the position is what is heard, not what is mixed', async () => {
  const graph = new FakeGraph();
  const { audio, last, player } = setup(graph);
  player.load('a.flac');
  assert.equal(player.route(), graph.graph.context);
  graph.time = 5;
  graph.delay = 0.4;
  await player.play({ at: 10 });
  assert.equal(player.contextTime(10), null);
  run(graph, audio(), 0.2);
  // The first sound is still on its way: the position waits at the start.
  assert.equal(player.position(), 10);
  run(graph, audio(), 0.8);
  assert.ok(Math.abs(player.position() - 10.6) < 1e-6);
  assert.ok(Math.abs(last().currentTime - 10.6) < 1e-6);
  // A sound for 12 s starts exactly when the song's 12 s is mixed.
  assert.ok(Math.abs(player.contextTime(12)! - 7) < 1e-6);
});

test('a pause in a context goes on from what was heard', async () => {
  const graph = new FakeGraph();
  const { audio, last, player } = setup(graph);
  player.load('a.flac');
  player.route();
  graph.delay = 0.4;
  await player.play({ at: 10 });
  run(graph, audio(), 1);
  player.pause();
  assert.ok(Math.abs(audio().currentTime - 10.6) < 1e-6);
  assert.ok(Math.abs(last().currentTime - 10.6) < 1e-6);
});

test('a new rate keeps the position and moves the context times', async () => {
  const graph = new FakeGraph();
  const { audio, player } = setup(graph);
  player.load('a.flac');
  player.route();
  await player.play({ at: 10 });
  run(graph, audio(), 1);
  player.setRate(0.5);
  assert.ok(Math.abs(player.position() - 11) < 1e-6);
  run(graph, audio(), 1);
  // Slowed down, the browser plays a little ahead of the time it reports.
  assert.ok(Math.abs(player.position() - 11.525) < 1e-6);
  assert.ok(Math.abs(player.contextTime(12)! - 2.95) < 1e-6);
});

test('stop closes the context; the next song gets a fresh element', async () => {
  const graph = new FakeGraph();
  const { audio, audios, last, player } = setup(graph);
  player.load('a.flac');
  player.setVolume(0.4);
  player.route();
  await player.play();
  player.stop();
  assert.equal(graph.closed, true);
  player.load('b.flac');
  assert.equal(audios.length, 2);
  assert.equal(audios[1]!.volume, 0.4);
  audio().fire('error'); // the old element no longer counts
  assert.equal(last().error, false);
});
