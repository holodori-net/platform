import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  char,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/** The tables of the account service; no other service reads or writes them. */
export const account = pgSchema('account');

const time = (name: string) => timestamp(name, { withTimezone: true });
const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
});

/** Website accounts. Deleting a row deletes everything else of that person. */
export const users = account.table('users', {
  createdAt: time('created_at').notNull().defaultNow(),
  defaultLinkId: uuid('default_link_id').references(
    (): AnyPgColumn => gameLinks.id,
    { onDelete: 'set null' },
  ),
  /** The name from Google or a system nickname; shown only to its owner. */
  displayName: text('display_name').notNull(),
  email: text('email').notNull(),
  id: id(),
  lastLoginAt: time('last_login_at').notNull().defaultNow(),
});

const userId = () =>
  uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

/** Sign-in methods; a person is recognised by this table, never by email. */
export const identities = account.table(
  'identities',
  {
    createdAt: time('created_at').notNull().defaultNow(),
    provider: text('provider').notNull(),
    subject: text('subject').notNull(),
    userId: userId(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.subject] }),
    index('identities_user_id').on(t.userId),
    check('identities_provider', sql`${t.provider} in ('google')`),
  ],
);

export const sessions = account.table(
  'sessions',
  {
    createdAt: time('created_at').notNull().defaultNow(),
    expiresAt: time('expires_at').notNull(),
    lastSeenAt: time('last_seen_at').notNull().defaultNow(),
    /** sha256 of the cookie's token; the token itself is not stored. */
    tokenHash: bytea('token_hash').primaryKey(),
    userId: userId(),
  },
  (t) => [
    index('sessions_user_id').on(t.userId),
    index('sessions_expires_at').on(t.expiresAt),
  ],
);

/** Which website account holds which game account; no game data. */
export const gameLinks = account.table(
  'game_links',
  {
    boundAt: time('bound_at').notNull().defaultNow(),
    id: id(),
    playerId: char('player_id', { length: 8 }).notNull().unique(),
    userId: userId(),
  },
  (t) => [index('game_links_user_id').on(t.userId)],
);

export const verificationCodes = account.table(
  'verification_codes',
  {
    code: text('code').notNull(),
    expiresAt: time('expires_at').notNull(),
    playerId: char('player_id', { length: 8 }).notNull(),
    userId: userId(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.playerId] })],
);

export const notifications = account.table(
  'notifications',
  {
    createdAt: time('created_at').notNull().defaultNow(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    id: id(),
    kind: text('kind').notNull(),
    readAt: time('read_at'),
    userId: userId(),
  },
  (t) => [
    // uuidv7 ids are in time order, so the list pages by id.
    index('notifications_list').on(t.userId, t.id),
    index('notifications_unread')
      .on(t.userId)
      .where(sql`${t.readAt} is null`),
    check('notifications_kind', sql`${t.kind} in ('profile_moved')`),
  ],
);

/** Uses per fixed time window; see `limits.ts`. */
export const rateCounters = account.table(
  'rate_counters',
  {
    count: integer('count').notNull(),
    key: text('key').notNull(),
    windowStart: time('window_start').notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
