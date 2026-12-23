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
    /**
     * The Taipei day the profile was first stored: from its end on, the state
     * at the end of every day is known. Null as long as `profile` is.
     */
    historyFrom: date('history_from'),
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

/**
 * The way back from the newest snapshot: a row holds, for the fields that
 * changed on that Taipei day, their values at its start. The state at the end
 * of a day is the `players` row with every later day undone, newest first.
 */
export const playerHistory = game.table(
  'player_history',
  {
    capturedOn: date('captured_on').notNull(),
    playerRef: uuid('player_ref')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    previous: jsonb('previous').$type<HistoryChanges>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerRef, t.capturedOn] })],
);
