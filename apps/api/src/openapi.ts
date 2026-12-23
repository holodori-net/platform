import {
  createPayloadSchemas,
  gameLocales,
  localizedTextSchema,
  metaSchema,
  versionEntrySchema,
} from '@holodori/game-data';
import { z } from 'zod';

/** Path prefix of the public API; the document's paths are relative to it. */
export const API_BASE = '/api/v1';

/** Cache lifetimes; the reference documents them per endpoint. */
export const cache = {
  /** Responses for the live version without `mv`: short, so new versions show up. */
  latest: 'public, max-age=60',
  /** `mv` given and live: the content of a version never changes. */
  immutable: 'public, max-age=31536000, immutable',
  /** `mv` given but no longer live: kept, but not forever in caches. */
  old: 'public, max-age=3600',
  /** The API reference itself. */
  reference: 'public, max-age=300',
  none: 'no-store',
} as const;

// --- Parameters, shared by the handlers and the reference ---------------------

export const gameParam = z
  .enum(['all', ...gameLocales])
  .default('jpn')
  .describe(
    'Game locale of the texts. `all` returns every localized text as an object keyed by game locale.',
  );
export const mvParam = z
  .string()
  .regex(/^[A-Za-z0-9._-]+$/)
  .describe(
    'Master version to read. Omitted: the live version, cached for 60 s. The live version: cached for a year. An older one still kept: cached for an hour.',
  );
export const idsParam = z
  .string()
  .describe(
    'Comma-separated card ids; only these cards are returned, in this order. Unknown ids are skipped.',
  );
/** The sections of the card list each `fields` value selects. */
export const cardFieldKeys = {
  cards: [],
  connect: ['connectEffects', 'connectExtents'],
  costumes: ['costumes'],
  searchText: ['searchTextByCardId'],
  skills: ['skills'],
  skillText: ['skillTexts'],
} as const;
type CardField = keyof typeof cardFieldKeys;
export const fieldsParam = z
  .string()
  .transform((value) => value.split(',').filter(Boolean))
  .pipe(
    z.array(z.enum(Object.keys(cardFieldKeys) as [CardField, ...CardField[]])),
  )
  .describe(
    'Comma-separated sections to return besides `cards`: `skillText` (`skillTexts`), `skills`, `connect` (`connectEffects`, `connectExtents`), `costumes`, `searchText` (`searchTextByCardId`); `cards` alone returns only the cards. Omitted: every section, which is large; a page should ask for what it shows.',
  );
export const cursorParam = z
  .string()
  .regex(/^\d+$/)
  .default('0')
  .describe('Where the page starts: `nextCursor` of the previous page.');
const cardIdParam = z
  .string()
  .describe('Card id, such as `card-00001-3-nrml-0000-00`.');
const themeFileParam = z
  .string()
  .regex(/^[A-Za-z0-9_-]+\.css$/)
  .describe('A member id followed by `.css`, such as `chr-00015.css`.');
const musicIdParam = z.string().describe('Song id, such as `m0076`.');
export const difficultyParam = z
  .enum(['easy', 'normal', 'hard', 'expert'])
  .describe('Difficulty of the chart.');
const memberIdParam = z
  .string()
  .describe('Member (character) id, such as `chr-00001`.');

// --- Schemas -------------------------------------------------------------------

const LocalizedText = z
  .union([z.string(), localizedTextSchema])
  .describe(
    'A text from the game: a string in the requested `game` locale (falling back to `jpn`, then `eng`, when that locale is empty), or with `game=all` an object with the text in every game locale.',
  );
const payload = createPayloadSchemas(LocalizedText);

const version = {
  assetRevision: z
    .string()
    .nullable()
    .describe(
      'Asset revision the image URLs of this version point to: `{versionCode}-{catalogRevision}`.',
    ),
  masterVersion: z
    .string()
    .describe('Master version the response was read from.'),
};

const ErrorResponse = z
  .object({
    error: z.object({
      code: z
        .string()
        .describe('Stable machine-readable code, such as `card_not_found`.'),
      message: z.string().describe('Human-readable detail.'),
    }),
  })
  .describe('Every error has this shape.');

const Health = z.object({
  assetRevision: z.string().nullable(),
  loadedAt: z.iso
    .datetime()
    .nullable()
    .describe('When the live version was last checked.'),
  masterVersion: z.string().nullable(),
  revision: z.string().describe('Git commit of the API build.'),
  startedAt: z.iso.datetime(),
  status: z.literal('ok'),
});

const MetaResponse = metaSchema
  .pick({
    assetRevision: true,
    builtAt: true,
    counts: true,
    gameLocales: true,
    masterVersion: true,
    versionCode: true,
  })
  .extend({
    rarityAnimation: z
      .string()
      .nullable()
      .describe(
        'Stored path of the rarity star animation, under the assets domain; null for data built before it was recorded.',
      ),
  })
  .describe('The live data version.');

const CardsResponse = payload.CardList.partial({
  connectEffects: true,
  connectExtents: true,
  costumes: true,
  searchTextByCardId: true,
  skills: true,
  skillTexts: true,
})
  .extend(version)
  .describe(
    'The cards and the sections `fields` selects. With `ids`, `skillTexts` and `searchTextByCardId` hold only those cards.',
  );
const HomeResponse = payload.Home.extend(version);
const SearchIndexResponse = payload.SearchIndex.extend(version);
const ThemesResponse = payload.Themes.extend(version);
const CardResponse = payload.CardDetail.extend(version);
const GachasResponse = payload.Gachas.extend(version);
const MembersResponse = payload.Members.extend(version);
const MemberPicturesResponse = payload.MemberPictures.extend(version);
const MemberProfileResponse = payload.MemberProfile.extend(version);
const MemberVoicesResponse = payload.MemberVoices.extend(version);
const MusicListResponse = payload.MusicList.extend(version);
const MusicResponse = payload.MusicDetail.extend(version);
const ChartResponse = payload.ChartPreview.extend(version);
const MemberResponse = z.object({
  ...version,
  cardIds: z
    .array(z.string())
    .describe('Ids of the member’s cards, in list order.'),
  member: payload.Member,
  theme: payload.MemberTheme.nullable(),
});
const VersionsResponse = z.object({
  nextCursor: z
    .string()
    .nullable()
    .describe('Cursor of the next page, or null on the last page.'),
  versions: z
    .array(versionEntrySchema)
    .describe('Data versions that went live, newest first, 20 per page.'),
});

/** Every named schema, under the name the reference shows. */
const schemas = {
  ...payload,
  CardResponse,
  CardsResponse,
  ChartResponse,
  ErrorResponse,
  GachasResponse,
  Health,
  HomeResponse,
  LocalizedText,
  MemberPicturesResponse,
  MemberProfileResponse,
  MemberResponse,
  MembersResponse,
  MemberVoicesResponse,
  MetaResponse,
  MusicListResponse,
  MusicResponse,
  SearchIndexResponse,
  ThemesResponse,
  VersionEntry: versionEntrySchema,
  VersionsResponse,
};

function componentSchemas(): Record<string, unknown> {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(schemas))
    registry.add(schema, { id });
  const { schemas: out } = z.toJSONSchema(registry, {
    io: 'input',
    target: 'draft-2020-12',
    unrepresentable: 'any',
    uri: (id) => `#/components/schemas/${id}`,
  });
  // Components need neither their own $id nor $schema.
  return Object.fromEntries(
    Object.entries(out).map(([id, schema]) => {
      const copy: Record<string, unknown> = { ...schema };
      delete copy.$id;
      delete copy.$schema;
      return [id, copy];
    }),
  );
}

// --- Document ----------------------------------------------------------------

type Param = {
  in: 'path' | 'query';
  name: string;
  required?: boolean;
  schema: z.ZodType;
};

const ref = (name: keyof typeof schemas) => ({
  $ref: `#/components/schemas/${name}`,
});

function parameter({ in: location, name, required, schema }: Param) {
  const json = z.toJSONSchema(schema, {
    io: 'input',
    target: 'draft-2020-12',
  }) as Record<string, unknown>;
  delete json.$schema;
  const { description, ...rest } = json;
  return {
    description,
    in: location,
    name,
    required: required ?? location === 'path',
    schema: rest,
  };
}

const cacheHeader = (description: string) => ({
  'Cache-Control': { description, schema: { type: 'string' } },
});

const versionedCache = cacheHeader(
  `\`${cache.latest}\` without \`mv\`; \`${cache.immutable}\` when \`mv\` is the live version; \`${cache.old}\` for an older version.`,
);

const error = (description: string) => ({
  content: { 'application/json': { schema: ref('ErrorResponse') } },
  description,
});

const errors = {
  versioned: {
    '400': error('`invalid_game`: unknown `game`.'),
    '404': error('`version_not_found`: `mv` is not a kept version.'),
    '503': error('`not_ready`: no data version is loaded yet.'),
  },
};

interface Operation {
  description: string;
  errors?: Record<string, unknown>;
  headers: Record<string, unknown>;
  params?: Param[];
  response: keyof typeof schemas;
  summary: string;
  tag: string;
}

function operation(op: Operation) {
  return {
    get: {
      description: op.description,
      parameters: (op.params ?? []).map(parameter),
      responses: {
        '200': {
          content: { 'application/json': { schema: ref(op.response) } },
          description: 'OK',
          headers: op.headers,
        },
        ...op.errors,
        '500': error('`internal`: an unexpected error; it is logged.'),
      },
      summary: op.summary,
      tags: [op.tag],
    },
  };
}

/** A versioned endpoint that answers with CSS instead of JSON. */
function stylesheet(op: {
  description: string;
  errors?: Record<string, unknown>;
  params?: Param[];
  summary: string;
}) {
  return {
    get: {
      description: op.description,
      parameters: [
        ...(op.params ?? []),
        { in: 'query' as const, name: 'mv', schema: mvParam },
      ].map(parameter),
      responses: {
        '200': {
          content: { 'text/css': { schema: { type: 'string' } } },
          description: 'OK',
          headers: versionedCache,
        },
        '404': errors.versioned['404'],
        '503': errors.versioned['503'],
        ...op.errors,
        '500': error('`internal`: an unexpected error; it is logged.'),
      },
      summary: op.summary,
      tags: ['Members'],
    },
  };
}

const versioned: Param[] = [
  { in: 'query', name: 'mv', schema: mvParam },
  { in: 'query', name: 'game', schema: gameParam },
];

/** One part of a playable member's page. */
const memberPart = (op: {
  description: string;
  response: keyof typeof schemas;
  summary: string;
}) =>
  operation({
    ...op,
    errors: {
      ...errors.versioned,
      '404': error(
        '`member_not_found`: not the id of a playable member, or the version was built before it had this; `version_not_found`: unknown `mv`.',
      ),
    },
    headers: versionedCache,
    params: [{ in: 'path', name: 'id', schema: memberIdParam }, ...versioned],
    tag: 'Members',
  });

/** The OpenAPI 3.1 document of the public API (`/internal` is not part of it). */
export function openApiDocument(revision: string) {
  return {
    openapi: '3.1.1',
    info: {
      title: 'holodori API',
      version: revision,
      description: [
        'Read-only data of hololive Dreams, as served by holodori.net. Unofficial; not affiliated with the game’s publisher.',
        '',
        'Every data response carries `masterVersion`: pass it as `mv` to read the same version again (such responses are cacheable for a year). Texts come in one game locale (`game`, default `jpn`) or all of them (`game=all`).',
      ].join('\n'),
    },
    servers: [{ url: API_BASE }],
    tags: [
      { name: 'Home' },
      { name: 'Cards' },
      { name: 'Members' },
      { name: 'Music' },
      { name: 'Gachas' },
      { name: 'Search' },
      { name: 'Versions' },
      { name: 'Service' },
    ],
    paths: {
      '/home': operation({
        description:
          'What the home page shows: the newest batch of cards, the newest songs and every member’s birthday.',
        errors: errors.versioned,
        headers: versionedCache,
        params: versioned,
        response: 'HomeResponse',
        summary: 'Home page data',
        tag: 'Home',
      }),
      '/cards': operation({
        description:
          'Every card, removed ones included (`removedAt`), with the skills, skill texts, costumes and connect effects they refer to. `fields` limits the sections.',
        errors: {
          ...errors.versioned,
          '400': error(
            '`invalid_game`: unknown `game`; `invalid_fields`: unknown `fields` value.',
          ),
        },
        headers: versionedCache,
        params: [
          ...versioned,
          { in: 'query', name: 'ids', schema: idsParam },
          { in: 'query', name: 'fields', schema: fieldsParam },
        ],
        response: 'CardsResponse',
        summary: 'List cards',
        tag: 'Cards',
      }),
      '/cards/{id}': operation({
        description: 'One card with its growth tables, groups and skills.',
        errors: {
          ...errors.versioned,
          '404': error(
            '`card_not_found`: unknown card id; `version_not_found`: unknown `mv`.',
          ),
        },
        headers: versionedCache,
        params: [{ in: 'path', name: 'id', schema: cardIdParam }, ...versioned],
        response: 'CardResponse',
        summary: 'Get a card',
        tag: 'Cards',
      }),
      '/gachas': operation({
        description:
          'Every gacha the archive of the game’s gacha list has recorded (since 2026-09-29), newest first and permanent gachas last, with its featured cards (`pickupCardIds`) and its pool (`cardIds`). Empty for a version built without the archive.',
        errors: errors.versioned,
        headers: versionedCache,
        params: versioned,
        response: 'GachasResponse',
        summary: 'List gachas',
        tag: 'Gachas',
      }),
      '/members': operation({
        description:
          'Every member, the groups they belong to, and their colour themes.',
        errors: errors.versioned,
        headers: versionedCache,
        params: versioned,
        response: 'MembersResponse',
        summary: 'List members',
        tag: 'Members',
      }),
      '/members/{id}': operation({
        description: 'One member, their theme and the ids of their cards.',
        errors: {
          ...errors.versioned,
          '404': error(
            '`member_not_found`: unknown member id; `version_not_found`: unknown `mv`.',
          ),
        },
        headers: versionedCache,
        params: [
          { in: 'path', name: 'id', schema: memberIdParam },
          ...versioned,
        ],
        response: 'MemberResponse',
        summary: 'Get a member',
        tag: 'Members',
      }),
      '/members/{id}/pictures': memberPart({
        description:
          'The pictures of a playable member: full art, room, outfits, park items, membership stickers, titles, birthday pictures, story expressions, Live skin and icons. Pictures with words in them come in the language of `game`.',
        response: 'MemberPicturesResponse',
        summary: 'Get a member’s pictures',
      }),
      '/members/{id}/profile': memberPart({
        description:
          'A playable member’s greeting, introduction, birthday, debut, fan name and channels, with how many cards they have and the songs they sing.',
        response: 'MemberProfileResponse',
        summary: 'Get a member’s profile',
      }),
      '/members/{id}/voices': memberPart({
        description:
          'The voice lines of a playable member, what they and each partner say to each other in a live, and the music of their profile, with the text of every line.',
        response: 'MemberVoicesResponse',
        summary: 'Get a member’s voices',
      }),
      '/music': operation({
        description:
          'Every song but the tutorial, upcoming ones included (`releasedAt` in the future), with the four difficulties’ levels, chart figures and fixed-condition score figures.',
        errors: errors.versioned,
        headers: versionedCache,
        params: versioned,
        response: 'MusicListResponse',
        summary: 'List songs',
        tag: 'Music',
      }),
      '/music/{id}': operation({
        description:
          'One song, its MV, live movie and slideshow images, and every combo event of its four charts (`scoring`) for working out score shares under any conditions.',
        errors: {
          ...errors.versioned,
          '404': error(
            '`music_not_found`: unknown song id; `version_not_found`: unknown `mv`.',
          ),
        },
        headers: versionedCache,
        params: [
          { in: 'path', name: 'id', schema: musicIdParam },
          ...versioned,
        ],
        response: 'MusicResponse',
        summary: 'Get a song',
        tag: 'Music',
      }),
      '/music/{id}/charts/{difficulty}': operation({
        description:
          'One chart of a song, packed for drawing (notes, holds, BPM and scroll speed changes, measures, game markers).',
        errors: {
          '404': error(
            '`chart_not_found`: unknown song or difficulty, or the version has no chart for it; `version_not_found`: unknown `mv`.',
          ),
          '503': errors.versioned['503'],
        },
        headers: versionedCache,
        params: [
          { in: 'path', name: 'id', schema: musicIdParam },
          { in: 'path', name: 'difficulty', schema: difficultyParam },
          { in: 'query', name: 'mv', schema: mvParam },
        ],
        response: 'ChartResponse',
        summary: 'Get a chart',
        tag: 'Music',
      }),
      '/themes': operation({
        description:
          'The colour tokens of every member theme, generated from the member’s four official colours and checked for contrast, for light and dark mode. The token names are the custom properties of the design system without the leading `--`.',
        errors: {
          '404': errors.versioned['404'],
          '503': errors.versioned['503'],
        },
        headers: versionedCache,
        params: [{ in: 'query', name: 'mv', schema: mvParam }],
        response: 'ThemesResponse',
        summary: 'Member theme tokens',
        tag: 'Members',
      }),
      '/themes.css': stylesheet({
        description:
          "Every member theme as CSS: per member, one block of custom properties for `[data-theme='{id}-light']` and one for `[data-theme='{id}-dark']`.",
        summary: 'All member themes as CSS',
      }),
      '/themes/{file}': stylesheet({
        description:
          "One member’s theme as CSS: the blocks `[data-theme='{id}-light']` and `[data-theme='{id}-dark']`.",
        errors: {
          '404': error(
            '`theme_not_found`: the member has no theme; `version_not_found`: unknown `mv`.',
          ),
        },
        params: [{ in: 'path', name: 'file', schema: themeFileParam }],
        summary: 'One member theme as CSS',
      }),
      '/search-index': operation({
        description:
          'The searchable names of every member, card and song, in every game language. Searching runs in the client: `createSearch` in `@holodori/game-data/search` indexes `documents` with MiniSearch.',
        errors: {
          '404': errors.versioned['404'],
          '503': errors.versioned['503'],
        },
        headers: versionedCache,
        params: [{ in: 'query', name: 'mv', schema: mvParam }],
        response: 'SearchIndexResponse',
        summary: 'Search index',
        tag: 'Search',
      }),
      '/meta': operation({
        description:
          'The live data version and how many cards, members and groups it has.',
        errors: { '503': errors.versioned['503'] },
        headers: cacheHeader(`\`${cache.latest}\``),
        response: 'MetaResponse',
        summary: 'Live version',
        tag: 'Versions',
      }),
      '/versions': operation({
        description:
          'Data versions that went live, newest first, each with the cards it added, changed and removed against the version before it (`changes`).',
        errors: {
          '400': error(
            '`invalid_cursor`: `cursor` is not a non-negative integer.',
          ),
        },
        headers: cacheHeader(`\`${cache.latest}\``),
        params: [{ in: 'query', name: 'cursor', schema: cursorParam }],
        response: 'VersionsResponse',
        summary: 'List versions',
        tag: 'Versions',
      }),
      '/healthz': operation({
        description: 'Liveness and the version the instance serves.',
        headers: cacheHeader(`\`${cache.none}\``),
        response: 'Health',
        summary: 'Health',
        tag: 'Service',
      }),
      '/openapi.json': {
        get: {
          description: 'This document.',
          responses: {
            '200': {
              content: { 'application/json': { schema: { type: 'object' } } },
              description: 'OK',
              headers: cacheHeader(`\`${cache.reference}\``),
            },
          },
          summary: 'OpenAPI document',
          tags: ['Service'],
        },
      },
      '/docs': {
        get: {
          description: 'A browsable reference of this document.',
          responses: {
            '200': {
              content: { 'text/html': { schema: { type: 'string' } } },
              description: 'OK',
              headers: cacheHeader(`\`${cache.reference}\``),
            },
          },
          summary: 'API reference page',
          tags: ['Service'],
        },
      },
    },
    components: { schemas: componentSchemas() },
  };
}

// --- Reference page ----------------------------------------------------------

/** Scalar's standalone build, pinned with its Subresource Integrity hash. */
const SCALAR = {
  integrity:
    'sha384-EqxZbpc6fWzLoOtNJjm24j61zNQ6Rx5036TDFn84mI+ScgpUOYBghjuYMGddOviy',
  src: 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.88.0/dist/browser/standalone.js',
};

export const referencePage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>holodori API reference</title>
  </head>
  <body>
    <div id="app"></div>
    <script src="${SCALAR.src}" integrity="${SCALAR.integrity}" crossorigin="anonymous"></script>
    <script>
      Scalar.createApiReference('#app', { url: '${API_BASE}/openapi.json' });
    </script>
  </body>
</html>
`;
