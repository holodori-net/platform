import { z } from 'zod';

/** Format version of every file under `data/`; raising it rebuilds every version. */
export const DATA_SCHEMA_VERSION = 18;

/**
 * The format versions a reader accepts. Later versions only add fields and
 * files, or drop fields no reader uses, so the API keeps serving the live
 * version while it is rebuilt.
 */
const schemaVersion = z.number().int().min(1).max(DATA_SCHEMA_VERSION);

const masterVersion = z.string().regex(/^[A-Za-z0-9._-]+$/);

/** `data/current.json`: the version the API serves. */
export const currentSchema = z.object({
  assetRevision: z.string().nullable(),
  builtAt: z.iso.datetime(),
  masterVersion,
  previous: masterVersion.nullable(),
  schemaVersion,
  versionCode: z.number().int(),
});
export type Current = z.infer<typeof currentSchema>;

/** What a version changed against the version that was live before it. */
export const versionChangesSchema = z.object({
  cards: z.object({
    added: z
      .array(z.string())
      .describe('Ids of the cards new in this version.'),
    changed: z
      .array(z.string())
      .describe(
        'Ids of the cards whose list data or skill texts differ from the earlier version.',
      ),
    removed: z
      .array(z.string())
      .describe('Ids of the cards this version no longer has in the game.'),
  }),
  music: z
    .object({
      added: z
        .array(z.string())
        .describe('Ids of the songs new in this version.'),
      removed: z
        .array(z.string())
        .describe('Ids of the songs this version no longer has.'),
    })
    .nullable()
    .default(null)
    .describe(
      'The songs added and removed, songs not open yet included. Null when they were not compared (versions built before songs were recorded).',
    ),
});
export type VersionChanges = z.infer<typeof versionChangesSchema>;

export const versionEntrySchema = z.object({
  assetRevision: z.string().nullable(),
  builtAt: z.iso.datetime(),
  cards: z.number().int().nonnegative(),
  changes: versionChangesSchema
    .nullable()
    .default(null)
    .describe(
      'The cards and songs added, changed and removed against the version live before this one. Null for the first version and for versions built before changes were recorded.',
    ),
  masterVersion,
  music: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .default(null)
    .describe(
      'How many songs the version has. Null for versions built before songs were recorded.',
    ),
  versionCode: z.number().int(),
});
export type VersionEntry = z.infer<typeof versionEntrySchema>;

/** `data/versions.json`: every build that went live, newest first. */
export const versionsSchema = z.object({
  schemaVersion,
  versions: z.array(versionEntrySchema),
});
export type Versions = z.infer<typeof versionsSchema>;

/** `data/{mv}/meta.json`. */
export const metaSchema = z.object({
  assetRevision: z.string().nullable(),
  builtAt: z.iso.datetime(),
  counts: z.object({
    cards: z.number().int().nonnegative(),
    groups: z.number().int().nonnegative(),
    members: z.number().int().nonnegative(),
    /** Absent in data built before the music files. */
    music: z.number().int().nonnegative().optional(),
  }),
  gameLocales: z.array(z.string()),
  masterVersion,
  /**
   * The stored path of the rarity star animation every card tile shows;
   * absent in data built before it was recorded here.
   */
  rarityAnimation: z.string().nullable().optional(),
  schemaVersion,
  versionCode: z.number().int(),
});
export type Meta = z.infer<typeof metaSchema>;

/** The envelope of the per-version payload files (cards, card details, members, home, search, themes). */
export const payloadEnvelopeSchema = z.looseObject({
  masterVersion,
  schemaVersion,
});

/** The files of a playable member's page (`model/member-pages.ts`). */
export const memberPageParts = ['profile', 'pictures', 'voices'] as const;
export type MemberPagePart = (typeof memberPageParts)[number];

export const dataPrefix = (masterVersion: string) => `data/${masterVersion}`;

export const dataKeys = {
  card: (mv: string, id: string) => `${dataPrefix(mv)}/cards/${id}.json`,
  cards: (mv: string) => `${dataPrefix(mv)}/cards.json`,
  current: 'data/current.json',
  gachas: (mv: string) => `${dataPrefix(mv)}/gachas.json`,
  home: (mv: string) => `${dataPrefix(mv)}/home.json`,
  /** One part of a playable member's page; absent before format 16. */
  memberPage: (mv: string, id: string, part: MemberPagePart) =>
    `${dataPrefix(mv)}/members/${id}/${part}.json`,
  members: (mv: string) => `${dataPrefix(mv)}/members.json`,
  meta: (mv: string) => `${dataPrefix(mv)}/meta.json`,
  music: (mv: string) => `${dataPrefix(mv)}/music.json`,
  musicChart: (mv: string, id: string, difficulty: string) =>
    `${dataPrefix(mv)}/music/${id}/${difficulty}.json`,
  musicDetail: (mv: string, id: string) => `${dataPrefix(mv)}/music/${id}.json`,
  search: (mv: string) => `${dataPrefix(mv)}/search.json`,
  themes: (mv: string) => `${dataPrefix(mv)}/themes.json`,
  versions: 'data/versions.json',
} as const;

/**
 * The build's step key: masterVersion, the assets it reads (the key of the
 * asset step, or the revision when that step left no marker), schemaVersion
 * and, when the build reads the gacha archive, the revision of its gacha list.
 */
export const dataKey = (
  masterVersion: string,
  assets: null | string,
  gachaRevision?: string,
) =>
  `${masterVersion}@${assets ?? 'none'}@${DATA_SCHEMA_VERSION}${gachaRevision === undefined ? '' : `@g${gachaRevision}`}`;
