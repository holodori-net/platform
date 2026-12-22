import type { MiddlewareHandler } from 'hono';

import { createHash, timingSafeEqual } from 'node:crypto';

import { HttpError } from './http.ts';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Lets a request through only with `Authorization: Bearer <token>`; for `/internal/*` routes. */
export function internalAuth(token: string): MiddlewareHandler {
  if (token.length < 32)
    throw new Error('the internal token must have at least 32 characters');
  const expected = digest(`Bearer ${token}`);
  return async (c, next) => {
    const header = c.req.header('Authorization') ?? '';
    if (!timingSafeEqual(digest(header), expected))
      throw new HttpError(401, 'unauthorized', 'internal token required');
    await next();
  };
}
