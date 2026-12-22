import type { Database } from '@holodori/server-kit';

import { and, desc, eq, inArray, lt } from 'drizzle-orm';

import type { NotificationsResponse } from './responses.ts';

import { gameLinks, notifications } from './schema.ts';

const PAGE = 20;
const KEEP_MS = 90 * 24 * 3_600_000;

/** One page, newest first; the returned ones count as read from now on. */
export async function readNotifications(
  db: Database,
  userId: string,
  cursor: string | undefined,
  now: Date,
): Promise<NotificationsResponse> {
  const rows = await db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        cursor ? lt(notifications.id, cursor) : undefined,
      ),
    )
    .orderBy(desc(notifications.id))
    .limit(PAGE + 1);
  const page = rows.slice(0, PAGE);
  const unread = page.filter((row) => !row.readAt).map((row) => row.id);
  if (unread.length > 0)
    await db
      .update(notifications)
      .set({ readAt: now })
      .where(inArray(notifications.id, unread));
  const mine = new Set(
    (
      await db
        .select({ playerId: gameLinks.playerId })
        .from(gameLinks)
        .where(eq(gameLinks.userId, userId))
    ).map(({ playerId }) => playerId),
  );
  return {
    nextCursor: rows.length > PAGE ? page.at(-1)!.id : null,
    notifications: page.map((row) => {
      const data = row.data as { name: string; playerId: string };
      return {
        createdAt: row.createdAt.toISOString(),
        data: { name: data.name, playerId: data.playerId },
        id: row.id,
        read: row.readAt !== null,
        rebound: mine.has(data.playerId),
        type: 'game_profile_moved',
      };
    }),
  };
}

export const deleteOldNotifications = (db: Database, now: Date) =>
  db
    .delete(notifications)
    .where(lt(notifications.createdAt, new Date(now.getTime() - KEEP_MS)));
