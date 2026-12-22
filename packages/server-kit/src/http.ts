import type { log } from '@holodori/core';
import type { MiddlewareHandler } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { matchedRoutes } from 'hono/route';

import { errorText } from './log.ts';

/** What an error answer may carry besides its code and message. */
export interface ErrorExtra {
  /** When a refused request may be tried again. */
  retryAt?: string;
  /** The in-game status that was just read. */
  status?: string;
}

/** An error the caller is told about: `{"error":{"code","message",…}}`. */
export class HttpError extends Error {
  readonly code: string;
  readonly extra: ErrorExtra;
  readonly status: ContentfulStatusCode;

  constructor(
    status: ContentfulStatusCode,
    code: string,
    message: string,
    extra: ErrorExtra = {},
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export interface ServiceAppOptions {
  log: typeof log;
  /** Whether the service can answer requests now, for `/readyz`. */
  ready: () => Promise<boolean>;
}

/** Hono variables shared by the services. */
export interface ApiEnv<V extends object = object> {
  Variables: V;
}

/**
 * A Hono app with what every service answers the same way: `/healthz`,
 * `/readyz`, the error format and no caching. A failure that is not an
 * `HttpError` is logged by route, without the address's parameters, and
 * answered as a bare 500.
 */
export function createServiceApp<V extends object = object>(
  options: ServiceAppOptions,
) {
  const app = new Hono<ApiEnv<V>>();
  app.use(async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  app.get('/healthz', (c) => c.json({ ok: true }));
  app.get('/readyz', async (c) => {
    const ok = await options.ready().catch(() => false);
    return c.json({ ok }, ok ? 200 : 503);
  });
  app.notFound((c) =>
    c.json({ error: { code: 'not_found', message: 'no such endpoint' } }, 404),
  );
  app.onError((error, c) => {
    c.header('Cache-Control', 'no-store');
    if (error instanceof HttpError)
      return c.json(
        {
          error: { code: error.code, message: error.message, ...error.extra },
        },
        error.status,
      );
    options.log('error', 'request failed', {
      error: errorText(error),
      method: c.req.method,
      route: matchedRoutes(c).at(-1)?.path,
    });
    return c.json(
      { error: { code: 'internal_error', message: 'something went wrong' } },
      500,
    );
  });
  return app;
}

/** CORS with credentials for the website's own origins, and nobody else. */
export const webCors = (origins: readonly string[]): MiddlewareHandler =>
  cors({
    allowHeaders: ['Content-Type'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
    exposeHeaders: ['Content-Disposition'],
    maxAge: 7200,
    origin: (origin) => (origins.includes(origin) ? origin : null),
  });

/** Refuses a write that does not come from one of the website's pages (CSRF). */
export const webOrigin =
  (origins: readonly string[]): MiddlewareHandler =>
  async (c, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) &&
      !origins.includes(c.req.header('Origin') ?? '')
    )
      throw new HttpError(
        403,
        'forbidden_origin',
        'this request must come from the website',
      );
    await next();
  };
