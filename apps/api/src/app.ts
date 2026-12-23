import type { Context } from 'hono';

import { LATEST_CACHE_TAG, log } from '@holodori/core';
import {
  dataKeys,
  type GameLocale,
  memberPageParts,
  type MemberThemeTokens,
  renderThemeCss,
} from '@holodori/game-data';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

import type { DataStore } from './store.ts';

import { projectLocale } from './locale.ts';
import {
  API_BASE,
  cache,
  cardFieldKeys,
  cursorParam,
  difficultyParam,
  fieldsParam,
  gameParam,
  openApiDocument,
  referencePage,
} from './openapi.ts';

export interface AppOptions {
  /** Git commit the image was built from. */
  revision: string;
  store: DataStore;
}

const LATEST_CACHE = cache.latest;
const IMMUTABLE_CACHE = cache.immutable;
const OLD_CACHE = cache.old;

const VERSIONS_PAGE = 20;

class ApiError extends Error {
  readonly code: string;
  readonly status: 400 | 404 | 503;

  constructor(status: 400 | 404 | 503, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function gameLocale(c: Context): 'all' | GameLocale {
  const game = gameParam.safeParse(c.req.query('game'));
  if (game.success) return game.data;
  throw new ApiError(
    400,
    'invalid_game',
    `unknown game locale: ${c.req.query('game')}`,
  );
}

/** The sections of the card list `fields` asks for, or undefined for all. */
function cardFields(c: Context): Set<string> | undefined {
  const raw = c.req.query('fields');
  if (raw === undefined) return undefined;
  const parsed = fieldsParam.safeParse(raw);
  if (!parsed.success)
    throw new ApiError(
      400,
      'invalid_fields',
      `fields must be a comma-separated list of: ${Object.keys(cardFieldKeys).join(', ')}`,
    );
  return new Set(
    parsed.data.flatMap((field) => ['cards', ...cardFieldKeys[field]]),
  );
}

const pick = (record: unknown, ids: ReadonlySet<string>) =>
  Object.fromEntries(
    Object.entries((record ?? {}) as Record<string, unknown>).filter(([id]) =>
      ids.has(id),
    ),
  );

/** A stylesheet response; the version it was read from leads as a comment. */
const css = (c: Context, masterVersion: string, blocks: string[]) =>
  c.body(
    `/* holodori themes, masterVersion ${masterVersion} */\n${blocks.join('')}`,
    200,
    {
      'Content-Type': 'text/css; charset=utf-8',
    },
  );

const project = (value: unknown, locale: 'all' | GameLocale) =>
  locale === 'all' ? value : projectLocale(value, locale);

export function createApp({ revision, store }: AppOptions) {
  const startedAt = new Date().toISOString();

  /** The version a request asks for, and how long its response may be cached. */
  async function version(c: Context) {
    const current = store.current();
    if (!current)
      throw new ApiError(503, 'not_ready', 'no data version is loaded yet');
    const mv = c.req.query('mv');
    if (mv === undefined || mv === current.masterVersion) {
      c.header(
        'Cache-Control',
        mv === undefined ? LATEST_CACHE : IMMUTABLE_CACHE,
      );
      return {
        assetRevision: current.assetRevision,
        masterVersion: current.masterVersion,
      };
    }
    const meta = await store.meta(mv);
    if (!meta)
      throw new ApiError(
        404,
        'version_not_found',
        `unknown masterVersion: ${mv}`,
      );
    c.header('Cache-Control', OLD_CACHE);
    return { assetRevision: meta.assetRevision, masterVersion: mv };
  }

  async function file(masterVersion: string, key: string) {
    const body = await store.file(masterVersion, key);
    if (!body)
      throw new ApiError(
        404,
        'not_found',
        `missing data file for ${masterVersion}`,
      );
    return body;
  }

  const document = openApiDocument(revision);
  const v1 = new Hono()
    // Public, read-only data without cookies: any origin may read it, and the
    // header never depends on the origin, so Cloudflare keeps one cache entry
    // per URL (docs/architecture.md, "Caching rules").
    .use(cors({ allowMethods: ['GET', 'HEAD'], maxAge: 86400, origin: '*' }))
    // Answers for the live version without `mv` follow the data: a data
    // release purges them from the CDN by this tag.
    .use(async (c, next) => {
      await next();
      if (c.res.headers.get('Cache-Control') === LATEST_CACHE)
        c.header('Cache-Tag', LATEST_CACHE_TAG);
    })
    .get('/openapi.json', (c) => {
      c.header('Cache-Control', cache.reference);
      return c.json(document);
    })
    .get('/docs', (c) => {
      c.header('Cache-Control', cache.reference);
      return c.html(referencePage);
    })
    .get('/healthz', (c) => {
      c.header('Cache-Control', cache.none);
      const current = store.current();
      return c.json({
        assetRevision: current?.assetRevision ?? null,
        loadedAt: store.loadedAt()?.toISOString() ?? null,
        masterVersion: current?.masterVersion ?? null,
        revision,
        startedAt,
        status: 'ok',
      });
    })
    .get('/meta', async (c) => {
      const current = store.current();
      if (!current)
        throw new ApiError(503, 'not_ready', 'no data version is loaded yet');
      const meta = await store.meta(current.masterVersion);
      if (!meta)
        throw new Error(`meta of live ${current.masterVersion} is missing`);
      c.header('Cache-Control', LATEST_CACHE);
      return c.json({
        assetRevision: current.assetRevision,
        builtAt: current.builtAt,
        counts: meta.counts,
        gameLocales: meta.gameLocales,
        masterVersion: current.masterVersion,
        rarityAnimation: meta.rarityAnimation ?? null,
        versionCode: current.versionCode,
      });
    })
    .get('/cards', async (c) => {
      const locale = gameLocale(c);
      const fields = cardFields(c);
      const at = await version(c);
      const body = await file(
        at.masterVersion,
        dataKeys.cards(at.masterVersion),
      );
      const ids = c.req.query('ids');
      let payload: Record<string, unknown> = body;
      if (ids !== undefined) {
        const cards = body.cards as { id: string }[];
        const byId = new Map(cards.map((card) => [card.id, card]));
        const found = ids
          .split(',')
          .filter(Boolean)
          .flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
        const foundIds = new Set(found.map((card) => card.id));
        payload = {
          ...body,
          cards: found,
          // The sections keyed by card id follow the selection.
          searchTextByCardId: pick(body.searchTextByCardId, foundIds),
          skillTexts: pick(body.skillTexts, foundIds),
        };
      }
      if (fields)
        payload = Object.fromEntries(
          Object.entries(payload).filter(([key]) => fields.has(key)),
        );
      return c.json({ ...at, ...(project(payload, locale) as object) });
    })
    .get('/cards/:id', async (c) => {
      const locale = gameLocale(c);
      const at = await version(c);
      const id = c.req.param('id');
      if (!/^[A-Za-z0-9._-]+$/.test(id))
        throw new ApiError(404, 'card_not_found', `unknown card: ${id}`);
      const body = await store.file(
        at.masterVersion,
        dataKeys.card(at.masterVersion, id),
      );
      if (!body)
        throw new ApiError(404, 'card_not_found', `unknown card: ${id}`);
      return c.json({ ...at, ...(project(body, locale) as object) });
    })
    .get('/home', async (c) => {
      const locale = gameLocale(c);
      const at = await version(c);
      const body = await file(
        at.masterVersion,
        dataKeys.home(at.masterVersion),
      );
      return c.json({ ...at, ...(project(body, locale) as object) });
    })
    .get('/search-index', async (c) => {
      const at = await version(c);
      // The documents hold every locale and are not projected.
      const body = await file(
        at.masterVersion,
        dataKeys.search(at.masterVersion),
      );
      return c.json({ ...at, ...body });
    })
    .get('/themes', async (c) => {
      const at = await version(c);
      const body = await file(
        at.masterVersion,
        dataKeys.themes(at.masterVersion),
      );
      return c.json({ ...at, ...body });
    })
    .get('/themes.css', async (c) => {
      const at = await version(c);
      const body = await file(
        at.masterVersion,
        dataKeys.themes(at.masterVersion),
      );
      const themes = body.themes as Record<string, MemberThemeTokens>;
      return css(
        c,
        at.masterVersion,
        Object.entries(themes).map(([id, tokens]) =>
          renderThemeCss(id, tokens),
        ),
      );
    })
    .get('/themes/:file{[A-Za-z0-9_-]+\\.css}', async (c) => {
      const at = await version(c);
      const id = c.req.param('file').slice(0, -'.css'.length);
      const body = await file(
        at.masterVersion,
        dataKeys.themes(at.masterVersion),
      );
      const themes = body.themes as Record<string, MemberThemeTokens>;
      const tokens = Object.hasOwn(themes, id) ? themes[id] : undefined;
      if (!tokens)
        throw new ApiError(404, 'theme_not_found', `unknown theme: ${id}`);
      return css(c, at.masterVersion, [renderThemeCss(id, tokens)]);
    })
    .get('/gachas', async (c) => {
      const locale = gameLocale(c);
      const at = await version(c);
      // A version built before the gachas were read has no such file.
      const body = (await store.file(
        at.masterVersion,
        dataKeys.gachas(at.masterVersion),
      )) ?? { gachas: [] };
      return c.json({ ...at, ...(project(body, locale) as object) });
    })
    .get('/members', async (c) => {
      const locale = gameLocale(c);
      const at = await version(c);
      const body = await file(
        at.masterVersion,
        dataKeys.members(at.masterVersion),
      );
      return c.json({ ...at, ...(project(body, locale) as object) });
    })
    .get('/members/:id', async (c) => {
      const locale = gameLocale(c);
      const at = await version(c);
      const id = c.req.param('id');
      const members = await file(
        at.masterVersion,
        dataKeys.members(at.masterVersion),
      );
      const member = (members.members as { id: string }[]).find(
        (m) => m.id === id,
      );
      if (!member)
        throw new ApiError(404, 'member_not_found', `unknown member: ${id}`);
      const theme =
        (members.themes as { id: string }[]).find((t) => t.id === id) ?? null;
      const cards = await file(
        at.masterVersion,
        dataKeys.cards(at.masterVersion),
      );
      const cardIds = (cards.cards as { characterId: string; id: string }[])
        .filter((card) => card.characterId === id)
        .map((card) => card.id);
      return c.json({
        ...at,
        cardIds,
        member: project(member, locale),
        theme: project(theme, locale),
      });
    })
    .get('/music', async (c) => {
      const locale = gameLocale(c);
      const at = await version(c);
      const body = await file(
        at.masterVersion,
        dataKeys.music(at.masterVersion),
      );
      return c.json({ ...at, ...(project(body, locale) as object) });
    })
    .get('/music/:id', async (c) => {
      const locale = gameLocale(c);
      const at = await version(c);
      const id = c.req.param('id');
      const body = /^m\d+$/.test(id)
        ? await store.file(
            at.masterVersion,
            dataKeys.musicDetail(at.masterVersion, id),
          )
        : undefined;
      if (!body)
        throw new ApiError(404, 'music_not_found', `unknown song: ${id}`);
      return c.json({ ...at, ...(project(body, locale) as object) });
    })
    .get('/music/:id/charts/:difficulty', async (c) => {
      const at = await version(c);
      const id = c.req.param('id');
      const difficulty = difficultyParam.safeParse(c.req.param('difficulty'));
      const body =
        /^m\d+$/.test(id) && difficulty.success
          ? await store.file(
              at.masterVersion,
              dataKeys.musicChart(at.masterVersion, id, difficulty.data),
            )
          : undefined;
      if (!body)
        throw new ApiError(
          404,
          'chart_not_found',
          `unknown chart: ${id} ${c.req.param('difficulty')}`,
        );
      return c.json({ ...at, ...body });
    })
    .get('/versions', async (c) => {
      const { versions } = await store.versions();
      const parsed = cursorParam.safeParse(c.req.query('cursor'));
      const cursor = parsed.success ? Number(parsed.data) : Number.NaN;
      if (!Number.isSafeInteger(cursor))
        throw new ApiError(
          400,
          'invalid_cursor',
          'cursor must be a non-negative integer',
        );
      const page = versions.slice(cursor, cursor + VERSIONS_PAGE);
      const next = cursor + VERSIONS_PAGE;
      c.header('Cache-Control', LATEST_CACHE);
      return c.json({
        nextCursor: next < versions.length ? String(next) : null,
        versions: page,
      });
    });
  // The parts of a playable member's page. A version of a format before 16 has
  // none of them; `/members/:id` answers for every version.
  for (const part of memberPageParts)
    v1.get(`/members/:id/${part}`, async (c) => {
      const locale = gameLocale(c);
      const at = await version(c);
      const id = c.req.param('id');
      const body = /^chr-[A-Za-z0-9]+$/.test(id)
        ? await store.file(
            at.masterVersion,
            dataKeys.memberPage(at.masterVersion, id, part),
          )
        : undefined;
      if (!body)
        throw new ApiError(
          404,
          'member_not_found',
          `no ${part} of member: ${id}`,
        );
      return c.json({ ...at, ...(project(body, locale) as object) });
    });

  const app = new Hono();
  app.route(API_BASE, v1);
  // In-cluster only: the IngressRoute does not route /internal.
  app.post('/internal/reload', async (c) => {
    const changed = await store.refresh();
    c.header('Cache-Control', 'no-store');
    return c.json({
      changed,
      masterVersion: store.current()?.masterVersion ?? null,
    });
  });
  app.notFound((c) =>
    c.json({ error: { code: 'not_found', message: 'Not found' } }, 404),
  );
  app.onError((err, c) => {
    if (err instanceof ApiError)
      return c.json(
        { error: { code: err.code, message: err.message } },
        err.status,
      );
    log('error', 'unhandled request error', {
      error: { message: err.message, stack: err.stack },
      path: c.req.path,
    });
    return c.json(
      { error: { code: 'internal', message: 'Internal error' } },
      500,
    );
  });
  return app;
}

export type AppType = ReturnType<typeof createApp>;
