import type {
  Database,
  GatewayPlayer,
  GatewayPlayerFull,
} from '@holodori/server-kit';

import { and, asc, desc, eq, inArray, lt, sql } from 'drizzle-orm';

import {
  applyChanges,
  difference,
  type HistoryChanges,
  historyFields,
  type PlayerSnapshot,
} from './profile.ts';
import { playerHistory, players } from './schema.ts';

const DAY = 86_400_000;
/** Days start at midnight in Taipei (UTC+8, no daylight saving). */
const TAIPEI = 8 * 3_600_000;

const taipeiDate = (time: Date) =>
  new Date(time.getTime() + TAIPEI).toISOString().slice(0, 10);
const startOfTaipeiDay = (time: Date) =>
  new Date(Math.floor((time.getTime() + TAIPEI) / DAY) * DAY - TAIPEI);

type Row = typeof players.$inferSelect;

const toPlayer = (row: Row): GatewayPlayer => ({
  lastAttemptAt: row.lastAttemptAt.toISOString(),
  level: row.level,
  name: row.name,
  oshiId: row.oshiMemberId,
  playerId: row.playerId,
  status: row.statusText,
  syncedAt: row.syncedAt.toISOString(),
});

/**
 * What happened on each day, oldest first, with the new values; the first day
 * has every field. `days` are the rows of the history, newest first.
 */
function forward(
  row: Row,
  days: (typeof playerHistory.$inferSelect)[],
): { changes: HistoryChanges; date: string }[] {
  if (!row.profile || !row.historyFrom) return [];
  const result: { changes: HistoryChanges; date: string }[] = [];
  let state = historyFields({ ...row, profile: row.profile });
  for (const { capturedOn, previous } of days) {
    const before = applyChanges(state, previous);
    result.push({ changes: difference(before, state), date: capturedOn });
    state = before;
  }
  result.push({ changes: state, date: row.historyFrom });
  return result.reverse();
}

export type PlayerStore = ReturnType<typeof createPlayerStore>;

/** The tables of game data: the newest snapshot and what changed when. */
export function createPlayerStore(db: Database) {
  return {
    async get(playerIds: string[]): Promise<GatewayPlayer[]> {
      if (playerIds.length === 0) return [];
      const rows = await db
        .select()
        .from(players)
        .where(inArray(players.playerId, playerIds));
      return rows.map(toPlayer);
    },

    async getFull(playerIds: string[]): Promise<GatewayPlayerFull[]> {
      if (playerIds.length === 0) return [];
      const rows = await db
        .select()
        .from(players)
        .where(inArray(players.playerId, playerIds));
      if (rows.length === 0) return [];
      const history = await db
        .select()
        .from(playerHistory)
        .where(
          inArray(
            playerHistory.playerRef,
            rows.map(({ id }) => id),
          ),
        )
        .orderBy(desc(playerHistory.capturedOn));
      return rows.map((row) => ({
        ...toPlayer(row),
        data: {
          avatarSourceUrl: row.avatarSourceUrl,
          emblems: row.emblems,
          fanMarkId: row.fanMarkId,
          idPublic: row.idPublic,
          level: row.level,
          name: row.name,
          oshiMemberId: row.oshiMemberId,
          profile: row.profile,
          rating: row.rating,
          statusText: row.statusText,
        },
        history: forward(
          row,
          history.filter(({ playerRef }) => playerRef === row.id),
        ),
      }));
    },

    /** Notes a try that brought no data; unknown players are not added. */
    async markAttempt(playerId: string, now: Date): Promise<void> {
      await db
        .update(players)
        .set({ lastAttemptAt: now })
        .where(eq(players.playerId, playerId));
    },

    /** Which of these to update next: longest untried, and not tried today. */
    async nextDue(playerIds: string[], now: Date): Promise<null | string> {
      if (playerIds.length === 0) return null;
      const [row] = await db
        .select({ playerId: players.playerId })
        .from(players)
        .where(
          and(
            sql`${players.playerId} = any(${sql.param(playerIds)}::bpchar[])`,
            lt(players.lastAttemptAt, startOfTaipeiDay(now)),
          ),
        )
        .orderBy(asc(players.lastAttemptAt))
        .limit(1);
      return row?.playerId ?? null;
    },

    /** Stores a snapshot, and in the history what it replaces. */
    save: (snapshot: PlayerSnapshot, now: Date): Promise<GatewayPlayer> =>
      db.transaction(async (tx) => {
        const today = taipeiDate(now);
        const [before] = await tx
          .select()
          .from(players)
          .where(eq(players.playerId, snapshot.playerId))
          .for('update');
        const values = {
          ...snapshot,
          historyFrom: before?.historyFrom ?? today,
          lastAttemptAt: now,
          syncedAt: now,
        };
        const [row] = await tx
          .insert(players)
          .values(values)
          .onConflictDoUpdate({ set: values, target: players.playerId })
          .returning();
        // Nothing is known about the start of the first day.
        if (before?.profile && values.historyFrom !== today) {
          const day = and(
            eq(playerHistory.playerRef, before.id),
            eq(playerHistory.capturedOn, today),
          );
          const [stored] = await tx.select().from(playerHistory).where(day);
          const last = historyFields({ ...before, profile: before.profile });
          // Several changes of one day count from its start, not one by one:
          // a value may have come back, or a section been hidden in between.
          const start = stored ? applyChanges(last, stored.previous) : last;
          const previous = difference(historyFields(snapshot), start);
          if (Object.keys(previous).length === 0)
            await tx.delete(playerHistory).where(day);
          else
            await tx
              .insert(playerHistory)
              .values({ capturedOn: today, playerRef: before.id, previous })
              .onConflictDoUpdate({
                set: { previous },
                target: [playerHistory.playerRef, playerHistory.capturedOn],
              });
        }
        return toPlayer(row!);
      }),
  };
}
