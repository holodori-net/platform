import type { Database } from '@holodori/server-kit';

import { asc, eq, isNull, sql } from 'drizzle-orm';

import type { GameGateway } from './gateway.ts';
import type { MeResponse } from './responses.ts';

import { LINK_LIMIT } from './game-profiles.ts';
import {
  gameLinks,
  identities,
  notifications,
  sessions,
  users,
  verificationCodes,
} from './schema.ts';

/** What the header and the account page show about the signed-in person. */
export async function readMe(
  deps: {
    db: Database;
    gateway: GameGateway;
    /** Told when the game-gateway does not answer; the rest is still shown. */
    onGatewayError: (error: unknown) => void;
  },
  userId: string,
): Promise<MeResponse> {
  const { db } = deps;
  const [[user], methods, links, unread] = await Promise.all([
    db.select().from(users).where(eq(users.id, userId)),
    db
      .select()
      .from(identities)
      .where(eq(identities.userId, userId))
      .orderBy(asc(identities.createdAt)),
    db.select().from(gameLinks).where(eq(gameLinks.userId, userId)),
    db.$count(
      notifications,
      sql`${eq(notifications.userId, userId)} and ${isNull(notifications.readAt)}`,
    ),
  ]);
  if (!user) return { user: null };
  const link = links.find(({ id }) => id === user.defaultLinkId);
  const player = link
    ? await deps.gateway.batch([link.playerId]).then(
        ({ players }) => players[0],
        (error: unknown) => {
          deps.onGatewayError(error);
          return undefined;
        },
      )
    : undefined;
  return {
    user: {
      defaultProfile:
        link && player
          ? {
              level: player.level,
              linkId: link.id,
              name: player.name,
              oshiId: player.oshiId,
            }
          : null,
      displayName: user.displayName,
      email: user.email,
      gameProfiles: { count: links.length, limit: LINK_LIMIT },
      id: user.id,
      loginMethods: methods.map(({ createdAt, provider }) => ({
        connectedAt: createdAt.toISOString(),
        email: user.email,
        provider,
      })),
      unreadNotifications: unread,
    },
  };
}

/** Everything stored about the person, and all data of the linked game accounts. */
export async function exportUser(
  deps: { db: Database; gateway: GameGateway; now: () => Date },
  userId: string,
): Promise<Record<string, unknown>> {
  const { db } = deps;
  const [[user], methods, visits, links, codes, notes] = await Promise.all([
    db.select().from(users).where(eq(users.id, userId)),
    db.select().from(identities).where(eq(identities.userId, userId)),
    db.select().from(sessions).where(eq(sessions.userId, userId)),
    db
      .select()
      .from(gameLinks)
      .where(eq(gameLinks.userId, userId))
      .orderBy(asc(gameLinks.boundAt)),
    db
      .select()
      .from(verificationCodes)
      .where(eq(verificationCodes.userId, userId)),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(asc(notifications.id)),
  ]);
  const { players } =
    links.length > 0
      ? await deps.gateway.batchFull(links.map(({ playerId }) => playerId))
      : { players: [] };
  return {
    account: {
      createdAt: user!.createdAt,
      displayName: user!.displayName,
      email: user!.email,
      id: user!.id,
      lastLoginAt: user!.lastLoginAt,
      loginMethods: methods.map(({ createdAt, provider, subject }) => ({
        connectedAt: createdAt,
        provider,
        subject,
      })),
      sessions: visits.map(({ createdAt, expiresAt, lastSeenAt }) => ({
        createdAt,
        expiresAt,
        lastSeenAt,
      })),
    },
    exportedAt: deps.now(),
    gameProfiles: links.map(({ boundAt, id, playerId }) => {
      const player = players.find((item) => item.playerId === playerId);
      return {
        boundAt,
        gameData: player?.data ?? null,
        history: player?.history ?? [],
        isDefault: id === user!.defaultLinkId,
        linkId: id,
        playerId,
        syncedAt: player?.syncedAt ?? null,
      };
    }),
    notifications: notes.map(({ createdAt, data, id, kind, readAt }) => ({
      createdAt,
      data,
      id,
      kind,
      readAt,
    })),
    pendingBindings: codes.map(({ code, expiresAt, playerId }) => ({
      code,
      expiresAt,
      playerId,
    })),
  };
}
