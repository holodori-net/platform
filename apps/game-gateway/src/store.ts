import type {
  Database,
  GatewayPlayer,
  GatewayPlayerFull,
} from '@holodori/server-kit';

import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm';

import {
  changedFields,
  type HistoryChanges,
  historyFields,
  mergeChanges,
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
        .orderBy(asc(playerHistory.capturedOn));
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
        history: history
          .filter(({ playerRef }) => playerRef === row.id)
          .map(({ capturedOn, changes }) => ({
            changes: changes as Record<string, unknown>,
            date: capturedOn,
          })),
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

    /** Stores a snapshot, and in the history what it changed. */
    save: (snapshot: PlayerSnapshot, now: Date): Promise<GatewayPlayer> =>
      db.transaction(async (tx) => {
        const values = { ...snapshot, lastAttemptAt: now, syncedAt: now };
        const [before] = await tx
          .select()
          .from(players)
          .where(eq(players.playerId, snapshot.playerId))
          .for('update');
        const [row] = await tx
          .insert(players)
          .values(values)
          .onConflictDoUpdate({ set: values, target: players.playerId })
          .returning();
        const after = historyFields(snapshot);
        // Players seen without their own profile have no history yet.
        const changes: HistoryChanges = before?.profile
          ? changedFields(
              historyFields({ ...before, profile: before.profile }),
              after,
            )
          : after;
        if (Object.keys(changes).length > 0) {
          const day = and(
            eq(playerHistory.playerRef, row!.id),
            eq(playerHistory.capturedOn, taipeiDate(now)),
          );
          const [today] = await tx.select().from(playerHistory).where(day);
          if (today)
            await tx
              .update(playerHistory)
              .set({ changes: mergeChanges(today.changes, changes) })
              .where(day);
          else
            await tx.insert(playerHistory).values({
              capturedOn: taipeiDate(now),
              changes,
              playerRef: row!.id,
            });
        }
        return toPlayer(row!);
      }),
  };
}
