/** How long, in seconds, the clocks look back or carry on by themselves. */
const WINDOW = 0.5;
const MAX_CARRY = 0.25;

/**
 * Where a song sits on the audio context's clock while the two run in the
 * same graph: the song's sample `m` leaves the graph at context time
 * `offset + m / rate`. Both clocks move in steps (one step per block the
 * device asks for, up to ~100 ms on some phones), but the difference is
 * smallest, and exact, at the end of a block: the lowest reading of the
 * last half second is the offset.
 */
export class SongAnchor {
  private last = -1;
  private readings: { at: number; offset: number }[] = [];

  /** Forgets the readings (a seek, a new rate, a stall). */
  reset() {
    this.last = -1;
    this.readings = [];
  }

  /** Adds a reading: the song's and the context's time now (s). */
  read(songTime: number, contextTime: number, rate: number) {
    const moved = this.last >= 0 && songTime > this.last;
    this.last = songTime;
    // A song that stands still (loading, a stall) says nothing.
    if (!moved) return;
    const offset = contextTime - songTime / rate;
    this.readings = this.readings.filter(
      (one) => contextTime - one.at < WINDOW && one.offset < offset,
    );
    this.readings.push({ at: contextTime, offset });
  }

  /** The context time at song time 0, or null until the song moves. */
  get offset(): null | number {
    return this.readings[0]?.offset ?? null;
  }
}

/** The error (s) up to which the shown position catches up by itself. */
const MAX_DRIFT = 1;
/** How much faster or slower than the song it may move to catch up. */
const MAX_CORRECTION = 0.6;
/** Correction per second of error. */
const GAIN = 5;

/**
 * The position shown on screen: it moves on every frame and never jumps
 * back. The position a browser reports does jump: some report it a few
 * times a second only, and on Bluetooth the output delay is unknown at the
 * start and then grows to half a second within the first second, which
 * holds the reported time still or moves it back. This one moves a little
 * slower or faster until it is right again. A seek calls `reset`.
 */
export class ShownPosition {
  private lastNow = 0;
  private lastRead = -1;
  private lastReadAt = 0;
  private moving = false;
  private shown = 0;

  reset() {
    this.lastRead = -1;
    this.moving = false;
  }

  /** The position (s) at `now` (s) when the song reports `read` (s). */
  tick(now: number, read: number, rate: number): number {
    if (read !== this.lastRead) {
      this.moving = this.lastRead >= 0;
      this.lastRead = read;
      this.lastReadAt = now;
    }
    // Between two readings it carries on, once the song has started.
    const carry = this.moving
      ? Math.min(MAX_CARRY, now - this.lastReadAt) * rate
      : 0;
    const target = read + carry;
    const step = now - this.lastNow;
    const error = target - (this.shown + step * rate);
    if (!this.moving || Math.abs(error) > MAX_DRIFT) this.shown = target;
    else {
      const correction = Math.min(
        MAX_CORRECTION,
        Math.max(-MAX_CORRECTION, (error / rate) * GAIN),
      );
      this.shown += step * rate * (1 + correction);
    }
    this.lastNow = now;
    return this.shown;
  }
}
