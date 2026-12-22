import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import type { Emblem, HistoryChanges, PlayerProfile } from './profile.ts';

/** Game data; only the game-gateway reads or writes it. */
export const game = pgSchema('game');

const time = (name: string) => timestamp(name, { withTimezone: true });

/** The newest snapshot of every player seen, bound to a website account or not. */
export const players = game.table(
  'players',
  {
    avatarSourceUrl: text('avatar_source_url'),
    avatarUpdatedAt: time('avatar_updated_at'),
    /** Null when the player does not publish them. */
    emblems: jsonb('emblems').$type<Emblem[]>(),
    fanMarkId: text('fan_mark_id'),
    /** Stands for the player in anything others can see, never `player_id`. */
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    idPublic: boolean('id_public').notNull(),
    lastAttemptAt: time('last_attempt_at').notNull(),
    level: integer('level').notNull(),
    name: text('name').notNull(),
    oshiMemberId: text('oshi_member_id'),
    playerId: char('player_id', { length: 8 }).notNull().unique(),
    /** Null until the player's own profile was looked up. */
    profile: jsonb('profile').$type<PlayerProfile>(),
    /** Null when the player does not publish it; the game answers 0 then. */
    rating: bigint('rating', { mode: 'number' }),
    statusText: text('status_text').notNull(),
    syncedAt: time('synced_at').notNull(),
  },
  (t) => [index('players_last_attempt_at').on(t.lastAttemptAt)],
);

/** What changed in a player's data, one row per player and Taipei day. */
export const playerHistory = game.table(
  'player_history',
  {
    capturedOn: date('captured_on').notNull(),
    changes: jsonb('changes').$type<HistoryChanges>().notNull(),
    playerRef: uuid('player_ref')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.playerRef, t.capturedOn] })],
);
