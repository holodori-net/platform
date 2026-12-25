import { LATEST_CACHE_TAG } from '@holodori/core';
import { isGameLocale, isSiteLocale } from '@holodori/game-data/language';
import { ogDownloadScale, OgError } from '@holodori/og/build';
import {
  ogThemeMember,
  parseShareImagePath,
  type ShareImage,
  shareImageVersion,
} from '@holodori/og/share-image';
import { Hono } from 'hono';

import type { Queue } from './queue.ts';
import type { Rendered } from './renderer.ts';

import { QueueFullError } from './queue.ts';
import { ApiError } from './sources.ts';

export interface AppDeps {
  /** The masterVersion the images are drawn from, when known for sure. */
  dataVersion(): Promise<string | undefined>;
  log(
    level: 'error' | 'info',
    msg: string,
    fields: Record<string, unknown>,
  ): void;
  queue: Queue;
  render(
    image: ShareImage,
    scale: number,
    options: { priority: 'download' | 'preview'; signal: AbortSignal },
  ): Promise<Rendered>;
  revision: string;
}

const level = (value: string | undefined) =>
  value !== undefined && /^\d{1,3}$/.test(value) ? Number(value) : NaN;

/**
 * The link preview images at the website's paths: /og/{site}/{game}/….jpg
 * and /og/{site}/site.jpg (see share-image.ts), the card download with
 * ?lv=&bloom= at twice the size, in the viewer's theme (&theme=&mode=).
 */
export function createApp(deps: AppDeps) {
  const app = new Hono();

  // The images are public and read without credentials, so any page may
  // read them. One answer for every origin: Cloudflare ignores `Vary: Origin`
  // and would hand one origin's cached answer to another.
  app.use(async (c, next) => {
    await next();
    c.header('access-control-allow-origin', '*');
  });

  app.get('/healthz', (c) =>
    c.json({ ok: true, revision: deps.revision, ...deps.queue.stats() }),
  );

  app.get('/og/*', async (c) => {
    const image = parseShareImagePath(
      c.req.path.slice('/og/'.length),
      isSiteLocale,
      isGameLocale,
    );
    if (!image) return c.notFound();
    const lv = c.req.query('lv');
    const bloom = c.req.query('bloom');
    let request: ShareImage = image;
    let scale = 1;
    if (image.kind === 'card' && (lv !== undefined || bloom !== undefined)) {
      const pick = { bloom: level(bloom), level: level(lv) };
      if (Number.isNaN(pick.bloom) || Number.isNaN(pick.level))
        return c.text('Bad request', 400);
      // The viewer's theme (P1OgDetailThemes): one the query cannot name
      // draws in the site's own light theme.
      const theme = c.req.query('theme');
      const member =
        theme !== undefined && ogThemeMember.test(theme) ? theme : null;
      const mode = member || theme === undefined ? c.req.query('mode') : null;
      request = {
        ...image,
        pick,
        theme: { member, mode: mode === 'dark' ? 'dark' : 'light' },
      };
      scale = ogDownloadScale;
    }
    try {
      // Read first: a version that changes while drawing is not this one's.
      const data = await deps.dataVersion();
      const rendered = await deps.render(request, scale, {
        priority: scale > 1 ? 'download' : 'preview',
        signal: c.req.raw.signal,
      });
      const version = c.req.query('v');
      const current =
        version !== undefined &&
        version === shareImageVersion(request, { app: deps.revision, data });
      return c.body(rendered.bytes as Uint8Array<ArrayBuffer>, 200, {
        // An address of the version drawn here (?v=) never changes. One of
        // another version is an old post, or a page newer than this service
        // or its data: it must not keep what is drawn now. The others
        // follow the data, so a data release purges them by their tag.
        'cache-control': current
          ? 'public, max-age=31536000, immutable'
          : version !== undefined
            ? 'public, max-age=300'
            : 'public, max-age=86400, s-maxage=604800',
        ...(version === undefined && { 'cache-tag': LATEST_CACHE_TAG }),
        'content-type': 'image/jpeg',
        etag: `"${rendered.key}"`,
        'x-og-source': rendered.source,
      });
    } catch (error) {
      const status =
        error instanceof OgError
          ? error.statusCode
          : error instanceof ApiError && error.statusCode === 404
            ? 404
            : null;
      if (status)
        return c.text(status === 404 ? 'Not found' : 'Bad request', status);
      // Busy, or the API cannot be reached for now (such as while the
      // tailnet is still coming up after a start): try again shortly.
      if (
        error instanceof QueueFullError ||
        (error instanceof ApiError && error.statusCode >= 500)
      ) {
        if (error instanceof ApiError)
          deps.log('error', 'image failed', {
            error: error.message,
            path: c.req.path,
          });
        return c.text('Busy', 503, {
          'cache-control': 'no-store',
          'retry-after': '5',
        });
      }
      // The client left; nobody reads the answer.
      if (c.req.raw.signal.aborted) return new Response(null, { status: 499 });
      deps.log('error', 'image failed', {
        error: error instanceof Error ? error.message : String(error),
        path: c.req.path,
      });
      return c.text('Internal error', 500, { 'cache-control': 'no-store' });
    }
  });

  return app;
}
