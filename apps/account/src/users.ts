import type { Database } from '@holodori/server-kit';

import { and, eq } from 'drizzle-orm';
import { randomInt } from 'node:crypto';

import type { GoogleUser } from './google.ts';

import { identities, users } from './schema.ts';

const NICKNAME_CHARACTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** 「玩家」 and four characters, for people whose Google account has no name. */
const nickname = () =>
  `玩家${Array.from({ length: 4 }, () => NICKNAME_CHARACTERS[randomInt(NICKNAME_CHARACTERS.length)]).join('')}`;

/**
 * The website account of a Google account, made on its first sign-in. Email
 * and name follow Google at every sign-in; a nickname given here stays.
 */
export async function signInUser(
  db: Database,
  google: GoogleUser,
  now: Date,
): Promise<{ created: boolean; userId: string }> {
  const name = google.name?.slice(0, 200) ?? null;
  const update = async (tx: Database): Promise<null | string> => {
    const [known] = await tx
      .select({ userId: identities.userId })
      .from(identities)
      .where(
        and(
          eq(identities.provider, 'google'),
          eq(identities.subject, google.subject),
        ),
      );
    if (!known) return null;
    await tx
      .update(users)
      .set({
        ...(name ? { displayName: name } : {}),
        email: google.email,
        lastLoginAt: now,
      })
      .where(eq(users.id, known.userId));
    return known.userId;
  };
  return db.transaction(async (tx) => {
    const known = await update(tx);
    if (known) return { created: false, userId: known };
    const [user] = await tx
      .insert(users)
      .values({
        createdAt: now,
        displayName: name ?? nickname(),
        email: google.email,
        lastLoginAt: now,
      })
      .returning({ id: users.id });
    const [added] = await tx
      .insert(identities)
      .values({
        createdAt: now,
        provider: 'google',
        subject: google.subject,
        userId: user!.id,
      })
      .onConflictDoNothing()
      .returning();
    if (added) return { created: true, userId: user!.id };
    // The same person signed in twice at once and the other one was first.
    await tx.delete(users).where(eq(users.id, user!.id));
    return { created: false, userId: (await update(tx))! };
  });
}

/** Deletes the account and, through its foreign keys, everything that belongs to it. */
export async function deleteUser(db: Database, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}
