import type { Bot } from './bot.ts';
import type { PlayerSnapshot } from './profile.ts';

import { GameUnavailable } from './bot.ts';

/** Too many people are looking players up. */
export class GameBusy extends Error {
  constructor() {
    super('waited too long for a turn');
    this.name = 'GameBusy';
  }
}

export interface PoolOptions {
  /** Calls per second and account, and how many may come at once. */
  burst?: number;
  /** After this many failures in a row an account rests. */
  failures?: number;
  maxWaitMs?: number;
  now?: () => number;
  perSecond?: number;
  restMs?: number;
}

interface Seat {
  bot: Bot;
  failures: number;
  refilledAt: number;
  restsUntil: number;
  tokens: number;
}

interface Waiting {
  done: Promise<null | PlayerSnapshot>;
  expiry: NodeJS.Timeout;
  playerId: string;
  reject: (error: Error) => void;
  resolve: (value: null | PlayerSnapshot) => void;
  since: number;
  userKey: string;
}

export interface PoolStats {
  busy: number;
  calls: number;
  failed: number;
  maxWaitMs: number;
  notFound: number;
  unavailable: number;
}

const noStats = (): PoolStats => ({
  busy: 0,
  calls: 0,
  failed: 0,
  maxWaitMs: 0,
  notFound: 0,
  unavailable: 0,
});

export type Pool = ReturnType<typeof createPool>;

/**
 * Shares the game accounts between everyone who looks something up: accounts
 * take turns, each with its own rate limit; one person has one call running at
 * a time; the background only gets a turn when nobody waits. Until `open` is
 * called (another pod may still be signed in) lookups wait in line.
 */
export function createPool(options: PoolOptions = {}) {
  const {
    burst = 5,
    failures: maxFailures = 3,
    maxWaitMs = 10_000,
    now = Date.now,
    perSecond = 1,
    restMs = 60_000,
  } = options;
  let seats: Seat[] | undefined;
  let next = 0;
  let timer: NodeJS.Timeout | undefined;
  let stats = noStats();
  const line: Waiting[] = [];
  const running = new Set<string>();

  const isAwake = (seat: Seat) => seat.restsUntil <= now();
  const isAvailable = () => !seats || seats.some(isAwake);

  function refill(seat: Seat): void {
    const time = now();
    seat.tokens = Math.min(
      burst,
      seat.tokens + ((time - seat.refilledAt) / 1000) * perSecond,
    );
    seat.refilledAt = time;
  }

  /** The next account in turn that may call now, except `not`. */
  function take(not?: Seat): Seat | undefined {
    if (!seats) return undefined;
    for (let step = 0; step < seats.length; step += 1) {
      const seat = seats[(next + step) % seats.length]!;
      refill(seat);
      if (seat === not || !isAwake(seat) || seat.tokens < 1) continue;
      seat.tokens -= 1;
      next = (next + step + 1) % seats.length;
      return seat;
    }
    return undefined;
  }

  async function call(
    seat: Seat,
    playerId: string,
  ): Promise<null | PlayerSnapshot> {
    stats.calls += 1;
    try {
      const player = await seat.bot.profile(playerId);
      seat.failures = 0;
      if (!player) stats.notFound += 1;
      return player;
    } catch (error) {
      stats.failed += 1;
      seat.failures += 1;
      if (seat.failures >= maxFailures) seat.restsUntil = now() + restMs;
      throw error;
    }
  }

  async function run(item: Waiting, seat: Seat): Promise<void> {
    running.add(item.userKey);
    stats.maxWaitMs = Math.max(stats.maxWaitMs, now() - item.since);
    try {
      item.resolve(
        await call(seat, item.playerId).catch((error: unknown) => {
          // The trouble may be this account's alone.
          const other = take(seat);
          if (!other) throw error;
          return call(other, item.playerId);
        }),
      );
    } catch (error) {
      item.reject(error as Error);
    } finally {
      running.delete(item.userKey);
      advance();
    }
  }

  function remove(item: Waiting): void {
    clearTimeout(item.expiry);
    line.splice(line.indexOf(item), 1);
  }

  /** Starts whatever can start, and wakes up when the next account is free. */
  function advance(): void {
    clearTimeout(timer);
    if (!isAvailable()) {
      for (const item of [...line]) {
        remove(item);
        stats.unavailable += 1;
        item.reject(new GameUnavailable('every game account is resting'));
      }
      return;
    }
    for (;;) {
      const item = line.find(({ userKey }) => !running.has(userKey));
      if (!item) return;
      const seat = take();
      if (!seat) break;
      remove(item);
      void run(item, seat);
    }
    if (seats) timer = setTimeout(advance, 100);
  }

  return {
    /** One call for the background updates; `skipped` when people are waiting. */
    async background(
      playerId: string,
    ): Promise<'skipped' | null | PlayerSnapshot> {
      const seat = line.length === 0 ? take() : undefined;
      return seat ? call(seat, playerId) : 'skipped';
    },

    /** Ends the turn-taking and signs the accounts out; lookups wait again. */
    async close(): Promise<void> {
      clearTimeout(timer);
      const closing = seats ?? [];
      seats = undefined;
      await Promise.all(closing.map(({ bot }) => bot.close()));
    },

    /** False while no account gets an answer from the game. */
    isAvailable,

    /** Reads one player now; null when the game knows none with this ID. */
    lookup(playerId: string, userKey: string): Promise<null | PlayerSnapshot> {
      // Someone else waits for the same player: one call answers both. A call
      // that already runs may be too old, the status could have changed since.
      const same = line.find((item) => item.playerId === playerId);
      if (same) return same.done;
      const { promise, reject, resolve } =
        Promise.withResolvers<null | PlayerSnapshot>();
      const item: Waiting = {
        done: promise,
        expiry: setTimeout(() => {
          remove(item);
          stats.busy += 1;
          reject(new GameBusy());
        }, maxWaitMs),
        playerId,
        reject,
        resolve,
        since: now(),
        userKey,
      };
      line.push(item);
      advance();
      return promise;
    },

    open(bots: Bot[]): void {
      seats = bots.map((bot) => ({
        bot,
        failures: 0,
        refilledAt: now(),
        restsUntil: 0,
        tokens: burst,
      }));
      advance();
    },

    /** The counts since the last call. */
    takeStats(): PoolStats {
      const taken = stats;
      stats = noStats();
      return taken;
    },
  };
}
