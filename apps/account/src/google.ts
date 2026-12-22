import { z } from 'zod';

import { randomToken, sha256 } from './keys.ts';

/** Google's OpenID Connect endpoints (accounts.google.com/.well-known/openid-configuration). */
export const GOOGLE_ENDPOINTS = {
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
};

const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface GoogleClient {
  /** The address that starts a sign-in, and what the callback needs to finish it. */
  authorize: () => {
    nonce: string;
    state: string;
    url: string;
    verifier: string;
  };
  /** Trades the callback's code for who signed in. */
  exchange: (
    code: string,
    login: { nonce: string; verifier: string },
  ) => Promise<GoogleUser>;
}

export interface GoogleOptions {
  clientId: string;
  clientSecret: string;
  endpoints?: typeof GOOGLE_ENDPOINTS;
  fetch?: typeof fetch;
  now?: () => Date;
  redirectUri: string;
}

export interface GoogleUser {
  email: string;
  /** Null when Google gives none. */
  name: null | string;
  subject: string;
}

const claimsSchema = z.object({
  aud: z.string(),
  azp: z.string().optional(),
  email: z.string().min(3).max(320),
  exp: z.number(),
  iss: z.string(),
  name: z.string().optional(),
  nonce: z.string(),
  sub: z.string().min(1).max(255),
});

/** Sign in with Google: authorization code flow with PKCE, state and nonce. */
export function createGoogle(options: GoogleOptions): GoogleClient {
  const endpoints = options.endpoints ?? GOOGLE_ENDPOINTS;
  const request = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  return {
    authorize() {
      const state = randomToken();
      const nonce = randomToken();
      const verifier = randomToken();
      const url = new URL(endpoints.authorize);
      url.search = new URLSearchParams({
        client_id: options.clientId,
        code_challenge: sha256(verifier).toString('base64url'),
        code_challenge_method: 'S256',
        nonce,
        prompt: 'select_account',
        redirect_uri: options.redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
      }).toString();
      return { nonce, state, url: url.href, verifier };
    },
    async exchange(code, login) {
      const response = await request(endpoints.token, {
        body: new URLSearchParams({
          client_id: options.clientId,
          client_secret: options.clientSecret,
          code,
          code_verifier: login.verifier,
          grant_type: 'authorization_code',
          redirect_uri: options.redirectUri,
        }),
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: unknown;
        id_token?: unknown;
      };
      if (!response.ok || typeof body.id_token !== 'string')
        throw new Error(
          `Google refused the code: ${response.status} ${String(body.error ?? 'no id_token')}`,
        );
      const claims = claimsSchema.parse(payload(body.id_token));
      // The token comes straight from Google over TLS, which stands in for
      // checking its signature (OpenID Connect Core 3.1.3.7, item 6).
      if (!ISSUERS.includes(claims.iss)) throw new Error('wrong issuer');
      if (claims.aud !== options.clientId) throw new Error('wrong audience');
      if (claims.azp !== undefined && claims.azp !== options.clientId)
        throw new Error('wrong authorized party');
      if (claims.exp * 1000 <= now().getTime())
        throw new Error('the id_token has expired');
      if (claims.nonce !== login.nonce) throw new Error('wrong nonce');
      return {
        email: claims.email,
        name: claims.name?.trim() || null,
        subject: claims.sub,
      };
    },
  };
}

function payload(token: string): unknown {
  const part = token.split('.')[1] ?? '';
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}
