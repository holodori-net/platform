import { type GatewayPlayer, HttpError } from '@holodori/server-kit';
import { testDatabase } from '@holodori/server-kit/testing';
import { fileURLToPath } from 'node:url';

import type { GameGateway } from '../src/gateway.ts';

import { createApp } from '../src/app.ts';
import { createGoogle } from '../src/google.ts';
import { createInternalApp } from '../src/internal.ts';
import { createKeys } from '../src/keys.ts';

export const WEB = 'https://www.holodori.net';
export const API = 'https://account-api.holodori.net';
const CLIENT_ID = 'test-client.apps.googleusercontent.com';

export interface FakeGoogleUser {
  email: string;
  name?: string;
  sub: string;
}

/** Google's token endpoint: hands out id_tokens for codes made with `code()`. */
export function fakeGoogle() {
  const codes = new Map<
    string,
    { challenge: string; claims: Record<string, unknown> }
  >();
  const calls: URLSearchParams[] = [];
  return {
    calls,
    code(
      authorizeUrl: string,
      user: FakeGoogleUser,
      claims: Record<string, unknown> = {},
    ): string {
      const query = new URL(authorizeUrl).searchParams;
      const code = `code-${codes.size}`;
      codes.set(code, {
        challenge: query.get('code_challenge')!,
        claims: {
          aud: query.get('client_id'),
          exp: 4_000_000_000,
          iss: 'https://accounts.google.com',
          nonce: query.get('nonce'),
          ...user,
          ...claims,
        },
      });
      return code;
    },
    fetch: (async (_url: string, init: RequestInit) => {
      const form = init.body as URLSearchParams;
      calls.push(form);
      const entry = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const { createHash } = await import('node:crypto');
      const challenge = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url');
      if (!entry || entry.challenge !== challenge)
        return Response.json({ error: 'invalid_grant' }, { status: 400 });
      const body = Buffer.from(JSON.stringify(entry.claims)).toString(
        'base64url',
      );
      return Response.json({ id_token: `e30.${body}.sig` });
    }) as unknown as typeof fetch,
  };
}

/** The game as the account service sees it through the game-gateway. */
export function fakeGateway(now: () => Date) {
  const game = new Map<
    string,
    { level: number; name: string; status: string }
  >();
  const stored = new Map<string, GatewayPlayer>();
  const refreshed: string[][] = [];
  const lookups: { playerId: string; userKey: string }[] = [];
  const state: { failure: 'game_busy' | 'game_unavailable' | null } = {
    failure: null,
  };
  const gateway: GameGateway = {
    batch: async (playerIds) => ({
      gameAvailable: state.failure !== 'game_unavailable',
      players: playerIds.flatMap((id) => stored.get(id) ?? []),
    }),
    batchFull: async (playerIds) => ({
      gameAvailable: true,
      players: playerIds.flatMap((id) => {
        const player = stored.get(id);
        return player ? [{ ...player, data: { rating: 1 }, history: [] }] : [];
      }),
    }),
    async lookup(playerId, userKey) {
      lookups.push({ playerId, userKey });
      if (state.failure) throw new HttpError(503, state.failure, 'no');
      const found = game.get(playerId);
      if (!found) throw new HttpError(404, 'player_not_found', 'no');
      const time = now().toISOString();
      const player = {
        ...found,
        lastAttemptAt: time,
        oshiId: 'chr-00001',
        playerId,
        syncedAt: time,
      };
      stored.set(playerId, player);
      return player;
    },
    refresh: async (playerIds) => {
      refreshed.push(playerIds);
    },
  };
  return { game, gateway, lookups, refreshed, state, stored };
}

type Json = Record<string, unknown>;

/** A browser: keeps cookies, sends the website's Origin. */
export function browser(app: ReturnType<typeof createApp>) {
  const jar = new Map<string, string>();
  async function send(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const response = await app.request(API + path, {
      headers: {
        Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
        Origin: WEB,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split('; ');
      const at = pair!.indexOf('=');
      const name = pair!.slice(0, at);
      if (attributes.includes('Max-Age=0')) jar.delete(name);
      else jar.set(name, pair!.slice(at + 1));
    }
    return response;
  }
  return {
    get: (path: string) => send('GET', path),
    jar,
    /** The answer's body, with the status it must have. */
    async json(
      status: number,
      method: string,
      path: string,
      body?: unknown,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ): Promise<any> {
      const response = await send(method, path, body);
      const answer = (await response.json()) as Json;
      if (response.status !== status)
        throw new Error(
          `${method} ${path}: ${response.status} ${JSON.stringify(answer)}`,
        );
      return answer;
    },
    send,
  };
}

export async function setUp() {
  const clock = { now: new Date('2027-01-10T04:00:00Z') };
  const now = () => clock.now;
  const { close, db } = await testDatabase(
    'account',
    fileURLToPath(new URL('../migrations', import.meta.url)),
  );
  const google = fakeGoogle();
  const gateway = fakeGateway(now);
  const logs: string[] = [];
  const app = createApp({
    cookie: { domain: 'holodori.net', name: '__Secure-hd_session' },
    db,
    gateway: gateway.gateway,
    google: createGoogle({
      clientId: CLIENT_ID,
      clientSecret: 'test-secret',
      fetch: google.fetch,
      now,
      redirectUri: `${API}/auth/google/callback`,
    }),
    keys: createKeys('a-secret-for-tests-0123456789-abcdef'),
    log: (level, msg, fields) => {
      logs.push(JSON.stringify({ level, msg, ...fields }));
    },
    now,
    ready: async () => true,
    webOrigin: WEB,
  });
  return {
    app,
    browser: () => browser(app),
    clock,
    close,
    db,
    gateway,
    google,
    internal: createInternalApp({
      db,
      log: () => undefined,
      ready: async () => true,
    }),
    later: (ms: number) => {
      clock.now = new Date(clock.now.getTime() + ms);
    },
    logs,
    /** Signs a browser in and returns where it ended up. */
    async signIn(
      client: ReturnType<typeof browser>,
      user: FakeGoogleUser,
      returnTo?: string,
    ): Promise<string> {
      const start = await client.get(
        `/auth/google/start${returnTo ? `?return_to=${encodeURIComponent(returnTo)}` : ''}`,
      );
      const address = start.headers.get('Location')!;
      const code = google.code(address, user);
      const state = new URL(address).searchParams.get('state')!;
      const end = await client.get(
        `/auth/google/callback?code=${code}&state=${state}`,
      );
      return end.headers.get('Location')!;
    },
  };
}
