import type { log as Log } from '@holodori/core';

import {
  type ApiEnv,
  type BoundPlayersResponse,
  createServiceApp,
  type Database,
  errorText,
  HttpError,
  internalAuth,
  playerIdSchema,
  webCors,
  webOrigin,
} from '@holodori/server-kit';
import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';

import type { GameGateway } from './gateway.ts';
import type { GoogleClient } from './google.ts';
import type { Keys } from './keys.ts';

import { createGameProfiles, type Person } from './game-profiles.ts';
import { exportUser, readMe } from './me.ts';
import { readNotifications } from './notifications.ts';
import { readReturnTo, returnUrls } from './return-to.ts';
import {
  createSession,
  deleteSession,
  readSession,
  SESSION_MS,
} from './sessions.ts';
import { deleteUser, signInUser } from './users.ts';

const OAUTH_COOKIE = '__Host-hd_oauth';
const OAUTH_MS = 10 * 60_000;

export interface AccountDeps {
  /** Set on the registrable domain, so that the other services get it too. */
  cookie: { domain: string; name: string };
  db: Database;
  gateway: GameGateway;
  google: GoogleClient;
  /** Shared secret of the services inside the cluster. */
  internalToken: string;
  keys: Keys;
  log: typeof Log;
  now?: () => Date;
  ready: () => Promise<boolean>;
  /** The website's address; the only place that may use this service. */
  webOrigin: string;
}

type Env = ApiEnv<{ person: Person }>;

const oauthSchema = z.object({
  locales: z.string(),
  nonce: z.string(),
  path: z.string().nullable(),
  state: z.string(),
  verifier: z.string(),
});
const linkSchema = z.object({ linkId: z.uuid() });
const uuidSchema = z.uuid();

async function readBody(c: Context): Promise<unknown> {
  if (!/^application\/json\b/i.test(c.req.header('Content-Type') ?? ''))
    throw new HttpError(415, 'invalid_body', 'send application/json');
  try {
    return await c.req.json();
  } catch {
    throw new HttpError(400, 'invalid_body', 'the body is not valid JSON');
  }
}

async function readPlayerId(c: Context): Promise<string> {
  const body = z
    .object({ playerId: playerIdSchema })
    .safeParse(await readBody(c));
  if (!body.success)
    throw new HttpError(
      400,
      'invalid_player_id',
      'a player ID is 8 characters, 0-9 and A-Z',
    );
  return body.data.playerId;
}

/** A link id from the address or the body; anything malformed is unknown. */
function readLinkId(value: unknown): string {
  const id = uuidSchema.safeParse(value);
  if (!id.success)
    throw new HttpError(404, 'link_not_found', 'this account has no such link');
  return id.data;
}

export function createApp(deps: AccountDeps): Hono<Env> {
  const { db, keys, log } = deps;
  const now = deps.now ?? (() => new Date());
  const urls = returnUrls(deps.webOrigin);
  const profiles = createGameProfiles({ db, gateway: deps.gateway, now });
  const app = createServiceApp<{ person: Person }>({ log, ready: deps.ready });

  const sendSession = (c: Context, token: string) =>
    setCookie(c, deps.cookie.name, token, {
      domain: deps.cookie.domain,
      httpOnly: true,
      maxAge: SESSION_MS / 1000,
      path: '/',
      sameSite: 'Lax',
      secure: true,
    });
  const clearSession = (c: Context) =>
    deleteCookie(c, deps.cookie.name, {
      domain: deps.cookie.domain,
      path: '/',
      secure: true,
    });
  const sessionToken = (c: Context) => getCookie(c, deps.cookie.name);

  /** The signed-in person or null; extends the session. */
  async function whoIs(c: Context): Promise<null | Person> {
    const token = sessionToken(c);
    const session = await readSession(db, token, now());
    if (!session) {
      if (token) clearSession(c);
      return null;
    }
    if (session.renewed) sendSession(c, token!);
    return { userId: session.userId, userKey: keys.userKey(session.subject) };
  }

  const signedIn: MiddlewareHandler<Env> = async (c, next) => {
    const person = await whoIs(c);
    if (!person) throw new HttpError(401, 'unauthorized', 'sign in first');
    c.set('person', person);
    await next();
  };

  const web = [webCors([deps.webOrigin]), webOrigin([deps.webOrigin])] as const;
  app.use('/v1/*', ...web);
  app.use('/auth/logout', ...web);
  app.use(
    bodyLimit({
      maxSize: 4096,
      onError: () => {
        throw new HttpError(413, 'invalid_body', 'the body is too large');
      },
    }),
  );

  app.get('/auth/google/start', (c) => {
    const { nonce, state, url, verifier } = deps.google.authorize();
    const to = readReturnTo(c.req.query('return_to'), deps.webOrigin);
    const expiresAt = new Date(now().getTime() + OAUTH_MS);
    setCookie(
      c,
      OAUTH_COOKIE,
      keys.seal({ ...to, nonce, state, verifier }, expiresAt),
      {
        httpOnly: true,
        maxAge: OAUTH_MS / 1000,
        path: '/',
        // Lax, not Strict: Google sends the browser back from its own site.
        sameSite: 'Lax',
        secure: true,
      },
    );
    return c.redirect(url);
  });

  app.get('/auth/google/callback', async (c) => {
    const cookie = getCookie(c, OAUTH_COOKIE);
    deleteCookie(c, OAUTH_COOKIE, { path: '/', secure: true });
    const login = oauthSchema.safeParse(
      cookie ? keys.open(cookie, now()) : null,
    );
    if (!login.success) {
      log('warn', 'sign-in failed', { reason: 'no valid cookie' });
      return c.redirect(
        urls.failed(readReturnTo(undefined, deps.webOrigin), 'failed'),
      );
    }
    const to = login.data;
    const { code, error, state } = c.req.query();
    if (state !== to.state) {
      log('warn', 'sign-in failed', { reason: 'state does not match' });
      return c.redirect(urls.failed(to, 'failed'));
    }
    if (error || !code) {
      if (error !== 'access_denied')
        log('warn', 'sign-in failed', {
          reason: `Google answered ${String(error).slice(0, 80)}`,
        });
      return c.redirect(
        urls.failed(to, error === 'access_denied' ? 'cancelled' : 'failed'),
      );
    }
    try {
      const user = await deps.google.exchange(code, to);
      const { created, userId } = await signInUser(db, user, now());
      const token = await createSession(db, userId, now());
      await deleteSession(db, sessionToken(c));
      sendSession(c, token);
      return c.redirect(created ? urls.newAccount(to) : urls.signedIn(to));
    } catch (failure) {
      log('error', 'sign-in failed', {
        reason:
          failure instanceof z.ZodError
            ? 'unexpected claims'
            : errorText(failure),
      });
      return c.redirect(urls.failed(to, 'failed'));
    }
  });

  app.post('/auth/logout', async (c) => {
    await deleteSession(db, sessionToken(c));
    clearSession(c);
    return c.body(null, 204);
  });

  app.get('/v1/me', async (c) => {
    const person = await whoIs(c);
    if (!person) return c.json({ user: null });
    return c.json(
      await readMe(
        {
          db,
          gateway: deps.gateway,
          onGatewayError: (error) =>
            log('warn', 'no game data for /v1/me', { error: errorText(error) }),
        },
        person.userId,
      ),
    );
  });

  app.delete('/v1/me', signedIn, async (c) => {
    await deleteUser(db, c.get('person').userId);
    clearSession(c);
    log('info', 'account deleted');
    return c.body(null, 204);
  });

  app.get('/v1/me/export', signedIn, async (c) => {
    const { userId } = c.get('person');
    const data = await exportUser({ db, gateway: deps.gateway, now }, userId);
    c.header(
      'Content-Disposition',
      `attachment; filename="holodori-net-user-${userId}.json"`,
    );
    c.header('Content-Type', 'application/json; charset=utf-8');
    return c.body(JSON.stringify(data, null, 2));
  });

  app.get('/v1/me/notifications', signedIn, async (c) => {
    const cursor = c.req.query('cursor');
    if (cursor !== undefined && !uuidSchema.safeParse(cursor).success)
      throw new HttpError(400, 'invalid_cursor', 'unknown cursor');
    return c.json(
      await readNotifications(db, c.get('person').userId, cursor, now()),
    );
  });

  const game = new Hono<Env>();
  game.get('/', async (c) => c.json(await profiles.list(c.get('person'))));
  game.post('/lookup', async (c) =>
    c.json(await profiles.lookup(c.get('person'), await readPlayerId(c))),
  );
  game.post('/code', async (c) =>
    c.json(await profiles.createCode(c.get('person'), await readPlayerId(c))),
  );
  game.post('/verify', async (c) =>
    c.json(await profiles.verify(c.get('person'), await readPlayerId(c))),
  );
  game.put('/default', async (c) => {
    const body = linkSchema.safeParse(await readBody(c));
    return c.json(
      await profiles.setDefault(c.get('person'), readLinkId(body.data?.linkId)),
    );
  });
  game.post('/:linkId/sync', async (c) =>
    c.json(
      await profiles.sync(c.get('person'), readLinkId(c.req.param('linkId'))),
    ),
  );
  game.delete('/:linkId', async (c) =>
    c.json(
      await profiles.remove(c.get('person'), readLinkId(c.req.param('linkId'))),
    ),
  );
  app.use('/v1/me/game-profiles/*', signedIn);
  app.route('/v1/me/game-profiles', game);

  app.use('/internal/*', internalAuth(deps.internalToken));
  app.get('/internal/v1/bound-players', async (c) =>
    c.json({
      playerIds: await profiles.boundPlayers(),
    } satisfies BoundPlayersResponse),
  );

  return app;
}
