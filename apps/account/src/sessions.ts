import type { Database } from '@holodori/server-kit';

import { and, eq, gt, lte } from 'drizzle-orm';

import { randomToken, sha256 } from './keys.ts';
import { identities, sessions } from './schema.ts';

const HOUR = 3_600_000;
/** A session ends after 30 days without a visit. */
export const SESSION_MS = 30 * 24 * HOUR;

export interface Session {
  /** Set when the session was just extended: send the cookie again. */
  renewed: boolean;
  /** Google's id of the person; only for `Keys.userKey`. */
  subject: string;
  userId: string;
}

/** Creates a session and returns its token, which is stored only as a hash. */
export async function createSession(
  db: Database,
  userId: string,
  now: Date,
): Promise<string> {
  const token = randomToken();
  await db.insert(sessions).values({
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_MS),
    lastSeenAt: now,
    tokenHash: sha256(token),
    userId,
  });
  return token;
}

/** The session of a token; extends it, writing at most once an hour. */
export async function readSession(
  db: Database,
  token: string | undefined,
  now: Date,
): Promise<null | Session> {
  if (!token || token.length > 100) return null;
  const tokenHash = sha256(token);
  const [row] = await db
    .select({
      lastSeenAt: sessions.lastSeenAt,
      subject: identities.subject,
      userId: sessions.userId,
    })
    .from(sessions)
    .innerJoin(identities, eq(identities.userId, sessions.userId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);
  if (!row) return null;
  const renewed = now.getTime() - row.lastSeenAt.getTime() >= HOUR;
  if (renewed)
    await db
      .update(sessions)
      .set({
        expiresAt: new Date(now.getTime() + SESSION_MS),
        lastSeenAt: now,
      })
      .where(eq(sessions.tokenHash, tokenHash));
  return { renewed, subject: row.subject, userId: row.userId };
}

export async function deleteSession(
  db: Database,
  token: string | undefined,
): Promise<void> {
  if (token)
    await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
}

export const deleteOldSessions = (db: Database, now: Date) =>
  db.delete(sessions).where(lte(sessions.expiresAt, now));
