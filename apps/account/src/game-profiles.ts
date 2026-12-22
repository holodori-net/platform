import type { Database, GatewayPlayer } from '@holodori/server-kit';

import { HttpError } from '@holodori/server-kit';
import { and, asc, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';

import type {
  DefaultResponse,
  GameProfile,
  GameProfilesResponse,
  LookupResponse,
  PendingBinding,
  ProfileResponse,
} from './responses.ts';

import { type GameGateway, isGameFailure } from './gateway.ts';
import { countUse, type LimitName, usedUp } from './limits.ts';
import {
  gameLinks,
  notifications,
  users,
  verificationCodes,
} from './schema.ts';

/** Game accounts per website account. */
export const LINK_LIMIT = 5;
const CODE_MS = 30 * 60_000;
const CODE_LENGTH = 8;
/** Codes shown again after a reload: the newest ones. */
const PENDING_LIMIT = 20;
/** Data older than this is updated when its owner looks at it. */
const STALE_MS = 6 * 3_600_000;
/** No vowels and nothing that looks alike, so that no word appears by chance. */
const CODE_CHARACTERS = '2345679CDFGHJKMNPQRTVWXZ';

export interface GameProfilesDeps {
  db: Database;
  gateway: GameGateway;
  now: () => Date;
}

/** Who asks: the website account, and its key for the limits (`Keys.userKey`). */
export interface Person {
  userId: string;
  userKey: string;
}

export type GameProfiles = ReturnType<typeof createGameProfiles>;

type Link = typeof gameLinks.$inferSelect;

const iso = (date: Date) => date.toISOString();
const newCode = () =>
  `HDN${Array.from({ length: CODE_LENGTH }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join('')}`;
/** People paste the code between other text, sometimes in full-width letters. */
const statusHasCode = (status: string, code: string) =>
  status.normalize('NFKC').toUpperCase().includes(code);
const linkNotFound = () =>
  new HttpError(404, 'link_not_found', 'this account has no such link');

/** Links between website accounts and game accounts: `/v1/me/game-profiles`. */
export function createGameProfiles(deps: GameProfilesDeps) {
  const { db, gateway, now } = deps;

  /** Counts a use, calls the game, and takes the use back if the game did not answer. */
  async function askGame(
    name: LimitName,
    subject: string,
    playerId: string,
    userKey: string,
  ): Promise<GatewayPlayer> {
    const refund = await countUse(db, name, subject, now());
    try {
      return await gateway.lookup(playerId, userKey);
    } catch (error) {
      if (isGameFailure(error)) await refund();
      throw error;
    }
  }

  const linksOf = (userId: string) =>
    db
      .select()
      .from(gameLinks)
      .where(eq(gameLinks.userId, userId))
      .orderBy(asc(gameLinks.boundAt), asc(gameLinks.id));

  async function defaultLinkOf(userId: string): Promise<null | string> {
    const [user] = await db
      .select({ id: users.defaultLinkId })
      .from(users)
      .where(eq(users.id, userId));
    return user?.id ?? null;
  }

  async function oneLink(userId: string, linkId: string): Promise<Link> {
    const [link] = await db
      .select()
      .from(gameLinks)
      .where(and(eq(gameLinks.id, linkId), eq(gameLinks.userId, userId)));
    if (!link) throw linkNotFound();
    return link;
  }

  function toProfile(
    link: Link,
    player: GatewayPlayer,
    more: {
      defaultLinkId: null | string;
      refreshing: boolean;
      retryAt: Date | undefined;
    },
  ): GameProfile {
    return {
      isDefault: link.id === more.defaultLinkId,
      level: player.level,
      linkId: link.id,
      name: player.name,
      oshiId: player.oshiId,
      playerId: link.playerId,
      refreshing: more.refreshing,
      syncAvailableAt: more.retryAt ? iso(more.retryAt) : null,
      syncedAt: player.syncedAt,
      syncFailed:
        Date.parse(player.lastAttemptAt) > Date.parse(player.syncedAt),
    };
  }

  /** The card of a link whose player was just read. */
  async function freshProfile(
    link: Link,
    player: GatewayPlayer,
  ): Promise<ProfileResponse> {
    const [defaultLinkId, blocked] = await Promise.all([
      defaultLinkOf(link.userId),
      usedUp(db, 'sync', [link.playerId], now()),
    ]);
    return {
      profile: toProfile(link, player, {
        defaultLinkId,
        refreshing: false,
        retryAt: blocked.get(link.playerId),
      }),
    };
  }

  /**
   * Changes to links run one at a time: moving a link touches two people's
   * links and defaults, and there are far too few changes for this to wait.
   */
  const changeLinks = <T>(change: (tx: Database) => Promise<T>): Promise<T> =>
    db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('account.game_links'))`,
      );
      return change(tx);
    });

  /** Makes the oldest link the default when there is none; returns the default. */
  async function ensureDefault(
    tx: Database,
    userId: string,
  ): Promise<null | string> {
    const [user] = await tx
      .select({ id: users.defaultLinkId })
      .from(users)
      .where(eq(users.id, userId));
    if (!user || user.id) return user?.id ?? null;
    const [oldest] = await tx
      .select({ id: gameLinks.id })
      .from(gameLinks)
      .where(eq(gameLinks.userId, userId))
      .orderBy(asc(gameLinks.boundAt), asc(gameLinks.id))
      .limit(1);
    if (!oldest) return null;
    await tx
      .update(users)
      .set({ defaultLinkId: oldest.id })
      .where(eq(users.id, userId));
    return oldest.id;
  }

  /** Links a player whose code was found; takes it from another account if it has it. */
  const link = (userId: string, player: GatewayPlayer): Promise<Link> =>
    changeLinks(async (tx) => {
      const { playerId } = player;
      const used = and(
        eq(verificationCodes.userId, userId),
        eq(verificationCodes.playerId, playerId),
      );
      const [current] = await tx
        .select()
        .from(gameLinks)
        .where(eq(gameLinks.playerId, playerId));
      if (current?.userId === userId) {
        await tx.delete(verificationCodes).where(used);
        return current;
      }
      if (
        (await tx.$count(gameLinks, eq(gameLinks.userId, userId))) >= LINK_LIMIT
      )
        throw limitReached();
      if (current) {
        await tx.delete(gameLinks).where(eq(gameLinks.id, current.id));
        await ensureDefault(tx, current.userId);
        await tx.insert(notifications).values({
          createdAt: now(),
          data: { name: player.name, playerId },
          kind: 'profile_moved',
          userId: current.userId,
        });
      }
      const [added] = await tx
        .insert(gameLinks)
        .values({ boundAt: now(), playerId, userId })
        .returning();
      await tx.delete(verificationCodes).where(used);
      await ensureDefault(tx, userId);
      return added!;
    });

  const limitReached = () =>
    new HttpError(
      409,
      'link_limit',
      `an account can have ${LINK_LIMIT} game accounts at most`,
    );

  return {
    /** Every linked player, for the game-gateway's background updates. */
    async boundPlayers(): Promise<string[]> {
      const rows = await db
        .select({ playerId: gameLinks.playerId })
        .from(gameLinks);
      return rows.map(({ playerId }) => playerId);
    },

    /** A new code for a player that was looked up before; replaces the last one. */
    async createCode(
      person: Person,
      playerId: string,
    ): Promise<PendingBinding> {
      const [links, { players }] = await Promise.all([
        linksOf(person.userId),
        gateway.batch([playerId]),
      ]);
      const player = players[0];
      if (!player)
        throw new HttpError(
          404,
          'player_not_found',
          'look the player up first',
        );
      if (
        links.length >= LINK_LIMIT &&
        !links.some((item) => item.playerId === playerId)
      )
        throw limitReached();
      const code = newCode();
      const expiresAt = new Date(now().getTime() + CODE_MS);
      await db
        .insert(verificationCodes)
        .values({ code, expiresAt, playerId, userId: person.userId })
        .onConflictDoUpdate({
          set: { code, expiresAt },
          target: [verificationCodes.userId, verificationCodes.playerId],
        });
      return pending(player, code, expiresAt);
    },

    async list(person: Person): Promise<GameProfilesResponse> {
      const [links, defaultLinkId, codes] = await Promise.all([
        linksOf(person.userId),
        defaultLinkOf(person.userId),
        db
          .select()
          .from(verificationCodes)
          .where(
            and(
              eq(verificationCodes.userId, person.userId),
              gt(verificationCodes.expiresAt, now()),
            ),
          )
          .orderBy(desc(verificationCodes.expiresAt))
          .limit(PENDING_LIMIT),
      ]);
      const linked = links.map(({ playerId }) => playerId);
      const waiting = codes
        .reverse()
        .filter(({ playerId }) => !linked.includes(playerId));
      const [{ gameAvailable, players }, blocked] = await Promise.all([
        gateway.batch([...linked, ...waiting.map(({ playerId }) => playerId)]),
        usedUp(db, 'sync', linked, now()),
      ]);
      const byId = new Map(players.map((player) => [player.playerId, player]));
      const isOld = (time: string) =>
        now().getTime() - Date.parse(time) > STALE_MS;
      const profiles: GameProfile[] = [];
      const stale: string[] = [];
      for (const item of links) {
        const player = byId.get(item.playerId);
        // Only possible after restoring one schema from an older backup.
        if (!player) {
          stale.push(item.playerId);
          continue;
        }
        // A failed update waits six hours too, before it is tried again.
        const refreshing =
          gameAvailable &&
          isOld(player.syncedAt) &&
          isOld(player.lastAttemptAt);
        if (refreshing) stale.push(item.playerId);
        profiles.push(
          toProfile(item, player, {
            defaultLinkId,
            refreshing,
            retryAt: blocked.get(item.playerId),
          }),
        );
      }
      // The data on hand is shown either way; the page asks again in 30 s.
      if (stale.length > 0) await gateway.refresh(stale).catch(() => undefined);
      return {
        gameAvailable,
        limit: LINK_LIMIT,
        pending: waiting.flatMap(({ code, expiresAt, playerId }) => {
          const player = byId.get(playerId);
          return player ? [pending(player, code, expiresAt)] : [];
        }),
        profiles: profiles.sort(
          (a, b) => Number(b.isDefault) - Number(a.isDefault),
        ),
      };
    },

    /** The first step of linking: is this the right player, and who has it? */
    async lookup(person: Person, playerId: string): Promise<LookupResponse> {
      const player = await askGame(
        'lookup',
        person.userKey,
        playerId,
        person.userKey,
      );
      const [current] = await db
        .select({ userId: gameLinks.userId })
        .from(gameLinks)
        .where(eq(gameLinks.playerId, playerId));
      return {
        boundTo: current
          ? current.userId === person.userId
            ? 'self'
            : 'other'
          : null,
        player: {
          level: player.level,
          name: player.name,
          oshiId: player.oshiId,
          playerId,
          status: player.status,
        },
      };
    },

    /** Removes the link only; the game data stays with the game-gateway. */
    remove: (person: Person, linkId: string): Promise<DefaultResponse> =>
      changeLinks(async (tx) => {
        const removed = await tx
          .delete(gameLinks)
          .where(
            and(eq(gameLinks.id, linkId), eq(gameLinks.userId, person.userId)),
          )
          .returning({ id: gameLinks.id });
        if (removed.length === 0) throw linkNotFound();
        return { defaultLinkId: await ensureDefault(tx, person.userId) };
      }),

    setDefault: (person: Person, linkId: string): Promise<DefaultResponse> =>
      changeLinks(async (tx) => {
        const updated = await tx
          .update(users)
          .set({ defaultLinkId: linkId })
          .where(
            and(
              eq(users.id, person.userId),
              sql`exists (select 1 from ${gameLinks} where ${gameLinks.id} = ${linkId} and ${gameLinks.userId} = ${person.userId})`,
            ),
          )
          .returning({ id: users.id });
        if (updated.length === 0) throw linkNotFound();
        return { defaultLinkId: linkId };
      }),

    async sync(person: Person, linkId: string): Promise<ProfileResponse> {
      const item = await oneLink(person.userId, linkId);
      const player = await askGame(
        'sync',
        item.playerId,
        item.playerId,
        person.userKey,
      );
      return freshProfile(item, player);
    },

    /** The last step of linking: the code must be in the in-game status now. */
    async verify(person: Person, playerId: string): Promise<ProfileResponse> {
      const [row] = await db
        .select()
        .from(verificationCodes)
        .where(
          and(
            eq(verificationCodes.userId, person.userId),
            eq(verificationCodes.playerId, playerId),
            gt(verificationCodes.expiresAt, now()),
          ),
        );
      if (!row)
        throw new HttpError(410, 'code_expired', 'get a new code first');
      const player = await askGame(
        'verify',
        person.userKey,
        playerId,
        person.userKey,
      );
      if (!statusHasCode(player.status, row.code))
        throw new HttpError(
          422,
          'code_not_in_status',
          'the code is not in the in-game status',
          { status: player.status },
        );
      return freshProfile(await link(person.userId, player), player);
    },
  };
}

const pending = (
  player: GatewayPlayer,
  code: string,
  expiresAt: Date,
): PendingBinding => ({
  code,
  expiresAt: iso(expiresAt),
  level: player.level,
  name: player.name,
  oshiId: player.oshiId,
  playerId: player.playerId,
});

export const deleteOldCodes = (db: Database, now: Date) =>
  db.delete(verificationCodes).where(lte(verificationCodes.expiresAt, now));
