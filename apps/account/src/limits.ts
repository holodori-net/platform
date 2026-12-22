import type { Database } from '@holodori/server-kit';

import { HttpError } from '@holodori/server-kit';
import { and, eq, inArray, lt, sql } from 'drizzle-orm';

import { rateCounters } from './schema.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Days start at midnight in Taipei (UTC+8, no daylight saving). */
const TAIPEI = 8 * 60 * MINUTE;

interface Limit {
  max: number;
  /** `day` counts from midnight in Taipei. */
  window: 'day' | number;
}

/**
 * Uses that end in a call to the game API. The aim is to keep people from
 * hitting the game through us, so an answer from the game counts, "no such
 * player" included, and a failure on our side or the game's does not.
 * Lookups and checks count per person, syncs per game account.
 */
export const LIMITS = {
  lookup: [
    { max: 10, window: 10 * MINUTE },
    { max: 50, window: 'day' },
  ],
  sync: [
    { max: 3, window: 30 * MINUTE },
    { max: 20, window: 'day' },
  ],
  verify: [
    { max: 20, window: 10 * MINUTE },
    { max: 50, window: 'day' },
  ],
} as const satisfies Record<string, readonly Limit[]>;

export type LimitName = keyof typeof LIMITS;

interface Window {
  end: Date;
  key: string;
  max: number;
  start: Date;
}

function windows(name: LimitName, subject: string, now: Date): Window[] {
  return LIMITS[name].map(({ max, window }) => {
    const [size, offset] =
      window === 'day' ? [DAY, TAIPEI] : [window as number, 0];
    const start = Math.floor((now.getTime() + offset) / size) * size - offset;
    return {
      end: new Date(start + size),
      key: `${name}:${window === 'day' ? 'day' : String(size / MINUTE)}:${subject}`,
      max,
      start: new Date(start),
    };
  });
}

const latest = (dates: Date[]) =>
  new Date(Math.max(...dates.map((date) => date.getTime())));

/**
 * Counts one use, or throws 429 with the time it works again. Counts before
 * the use, in one statement per window, so that parallel requests cannot
 * slip past the limit. Returns how to take the use back.
 */
export async function countUse(
  db: Database,
  name: LimitName,
  subject: string,
  now: Date,
): Promise<() => Promise<void>> {
  const all = windows(name, subject, now);
  await db.transaction(async (tx) => {
    const full: Date[] = [];
    for (const { end, key, max, start } of all) {
      const [row] = await tx
        .insert(rateCounters)
        .values({ count: 1, key, windowStart: start })
        .onConflictDoUpdate({
          set: { count: sql`${rateCounters.count} + 1` },
          target: [rateCounters.key, rateCounters.windowStart],
        })
        .returning({ count: rateCounters.count });
      if (row!.count > max) full.push(end);
    }
    // Thrown inside the transaction: a refused request is not counted.
    if (full.length > 0)
      throw new HttpError(
        429,
        name === 'sync' ? 'sync_limit' : 'too_many_attempts',
        'the limit is used up for now',
        { retryAt: latest(full).toISOString() },
      );
  });
  return async () => {
    for (const { key, start } of all)
      await db
        .update(rateCounters)
        .set({ count: sql`greatest(${rateCounters.count} - 1, 0)` })
        .where(
          and(eq(rateCounters.key, key), eq(rateCounters.windowStart, start)),
        );
  };
}

/** For each subject whose limit is used up, when it works again. */
export async function usedUp(
  db: Database,
  name: LimitName,
  subjects: readonly string[],
  now: Date,
): Promise<Map<string, Date>> {
  const all = subjects.flatMap((subject) =>
    windows(name, subject, now).map((window) => ({ ...window, subject })),
  );
  if (all.length === 0) return new Map();
  const rows = await db
    .select()
    .from(rateCounters)
    .where(
      inArray(
        rateCounters.key,
        all.map(({ key }) => key),
      ),
    );
  const result = new Map<string, Date>();
  for (const { end, key, max, start, subject } of all) {
    const row = rows.find(
      (item) =>
        item.key === key && item.windowStart.getTime() === start.getTime(),
    );
    if (row && row.count >= max)
      result.set(subject, latest([end, result.get(subject) ?? end]));
  }
  return result;
}

/** Windows that ended; the longest one is a day. */
export const deleteOldCounters = (db: Database, now: Date) =>
  db
    .delete(rateCounters)
    .where(lt(rateCounters.windowStart, new Date(now.getTime() - 2 * DAY)));
