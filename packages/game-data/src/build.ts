import {
  log,
  readDone,
  recordRun,
  type S3Client,
  stableJson,
  writeDone,
} from '@holodori/core';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';

import type { CardDetailPayload } from './model/cards/detail.ts';
import type { CardListPayload } from './model/cards/list-data.ts';
import type { ReplayedHistory } from './replay/replay.ts';

import {
  type Current,
  currentSchema,
  DATA_SCHEMA_VERSION,
  dataKey,
  dataKeys,
  dataPrefix,
  type Meta,
  metaSchema,
  type VersionChanges,
  type Versions,
  versionsSchema,
} from './files.ts';
import { gameLocales } from './language.ts';
import {
  type AssetResolver,
  cardArtwork,
  cardImages,
  cardMedia,
  cardVoice,
  costumeImages,
  keepImages,
  memberImages,
  noAssets,
  skillEffectIcons,
} from './model/assets.ts';
import {
  applyCardHistory,
  cardChanges,
  type CardHistoryBaseline,
} from './model/cards/history.ts';
import { buildCardSkillTexts } from './model/cards/skill-texts.ts';
import { cardObtain, type GachaData } from './model/gachas.ts';
import { buildHome } from './model/home.ts';
import { buildMusic, musicChanges } from './model/music.ts';
import { payloadSchemas } from './payloads.ts';
import { buildSearchDocuments } from './search.ts';
import { readCardDetail, readCardDetailIndex } from './source/card-detail.ts';
import { readCardList } from './source/card-list.ts';
import { readCharacterList } from './source/character-list.ts';
import { transformCharacters } from './source/converters/characters.ts';
import { createGameDatabase, type GameDatabase } from './source/database.ts';
import { readMemberGroups } from './source/member-groups.ts';
import { readMemberPages } from './source/member-pages.ts';
import { readMemberThemes } from './source/member-themes.ts';
import { readMusic } from './source/music.ts';
import { buildThemes } from './theme-tokens.ts';

export interface BuildContext {
  assetRevision: null | string;
  /**
   * Resolves the images of the asset revision to their stored paths; without
   * it the payloads have no image paths.
   */
  assets?: AssetResolver;
  builtAt: string;
  /**
   * The text of each song chart by `{musicId}_{difficulty}` (asset rule
   * `music-chart`); without it the songs have no chart figures.
   */
  charts?: ReadonlyMap<string, string>;
  /** The archived gachas, newest first; null when the build has no archive. */
  gachas: GachaData[] | null;
  /** The card list of the build this one follows, when there is one. */
  history?: CardHistoryBaseline;
  masterVersion: string;
  versionCode: number;
}

export interface BuiltFiles {
  /**
   * Ids of the removed cards carried over from `context.history`; their
   * detail files are not in `files` and are copied from the earlier build.
   */
  carried?: string[];
  files: Map<string, unknown>;
  meta: Meta;
  /** What the build left out because it could not read it. */
  problems?: string[];
}

export interface DataBuildDeps {
  /**
   * The public assets bucket (`objects/`), where the song charts are read
   * from; without it the build reads no charts.
   */
  assetsBucket?: string;
  /** The pipeline bucket: reads `master/` and `assets/`, writes `data/` and `runs/`. */
  bucket: string;
  /** Builds every file of one version from the master database at `path`. */
  build: (path: string, context: BuildContext) => Promise<BuiltFiles>;
  /**
   * Reads every gacha from the archive of the game's gacha list (`archive/`
   * of the pipeline bucket). Without it the build has no gacha data.
   */
  gachas?: () => Promise<GachaData[]>;
  log: typeof log;
  now: () => Date;
  s3: S3Client;
}

export interface DataBuildOptions {
  /** The asset revision the data refers to; default: `assets/latest.json`, or none. */
  assetRevision?: null | string;
  /**
   * The revision of the archived gachas the caller saw, which becomes part
   * of the step key so that a new or changed gacha rebuilds the version.
   */
  gachaRevision?: string;
  masterVersion: string;
  /**
   * History worked out by replaying the earlier master versions
   * (`replayHistory`). The build then takes its baseline, the removed cards'
   * detail files and the earlier `data/versions.json` entries from it rather
   * than from the bucket, and always runs. Only the live version, or the
   * first one, can be built this way.
   */
  replayed?: ReplayedHistory;
}

export type DataBuildResult =
  | {
      cards: number;
      current: Current;
      files: number;
      key: string;
      prefix: string;
      runId: string;
      skipped: false;
    }
  | { key: string; prefix: string; skipped: true };

/** Raised when the new data fails validation; the live version is untouched. */
export class DataValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataValidationError';
  }
}

/** Checks a payload against the schema the API documents for it. */
function checked<T>(schema: z.ZodType<T>, value: T, what: string): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new DataValidationError(
      `${what} does not match its schema: ${z.prettifyError(result.error)}`,
    );
  return value;
}

const masterManifestSchema = z.object({
  app: z.object({ versionCode: z.number().int() }),
  masterVersion: z.string(),
});
/** `assets/latest.json` of the asset pipeline (`@holodori/assets`). */
const latestAssetsSchema = z.object({ revisionId: z.string().min(1) });
/**
 * `assets/{revisionId}/index.json` of the asset pipeline: the outputs of
 * the rules marked `index`, as `{rule: {id: {variant: stored path}}}`.
 */
const assetIndexSchema = z.object({
  rules: z.record(
    z.string(),
    z.record(z.string(), z.record(z.string(), z.string().min(1))),
  ),
});

/** Only the API reads these files; a version is rebuilt for a new asset revision. */
const json = { cacheControl: 'no-cache', contentType: 'application/json' };

async function readJson<T>(
  s3: S3Client,
  bucket: string,
  key: string,
  schema: z.ZodType<T>,
): Promise<T | undefined> {
  const object = await s3.get(bucket, key);
  if (!object) return undefined;
  return schema.parse(JSON.parse(new TextDecoder().decode(object.body)));
}

/** The ids of a stored music list. */
const songIdsSchema = z.object({
  music: z.array(z.object({ id: z.string() })),
});

/** A payload file of any accepted format version. */
const payloadFileSchema = z.looseObject({});

/** Reads a card list of an earlier build; files of format 1 lack the newer fields. */
function parseBaselineList(value: unknown, what: string): CardListPayload {
  const { masterVersion, schemaVersion, ...body } =
    payloadFileSchema.parse(value);
  void masterVersion;
  void schemaVersion;
  const cards = z.array(z.looseObject({})).parse(body.cards);
  const result = payloadSchemas.CardList.safeParse({
    skillTexts: {},
    ...body,
    cards: cards.map((card) => ({
      addedAt: null,
      images: cardImages(noAssets, null),
      removedAt: null,
      ...card,
    })),
  });
  if (!result.success)
    throw new DataValidationError(
      `${what} does not match its schema: ${z.prettifyError(result.error)}`,
    );
  // Format 1 had the skill rows but not the texts composed from them.
  return body.skillTexts === undefined
    ? { ...result.data, skillTexts: buildCardSkillTexts(result.data) }
    : result.data;
}

/**
 * The detail file of a removed card, copied from the build that last had it
 * and marked with the list's dates and the version it was last seen in.
 */
export function carriedDetail(
  value: unknown,
  list: CardListPayload,
  baseline: CardHistoryBaseline,
  id: string,
): CardDetailPayload {
  const { masterVersion, schemaVersion, ...body } =
    payloadFileSchema.parse(value);
  void masterVersion;
  void schemaVersion;
  const card = list.cards.find((item) => item.id === id);
  if (!card) throw new Error(`carried card ${id} is not in the card list`);
  const costumes = z
    .record(z.string(), z.looseObject({}))
    .parse(body.costumes ?? {});
  const result = payloadSchemas.CardDetail.safeParse({
    artwork: cardArtwork(noAssets),
    characterImages: memberImages(noAssets, null),
    media: cardMedia(noAssets, null, null),
    obtain: null,
    skillIcons: { active: {}, passive: {} },
    skillText: list.skillTexts[id],
    voices: [],
    ...body,
    card: {
      ...z.looseObject({}).parse(body.card),
      addedAt: card.addedAt,
      images: card.images,
      removedAt: card.removedAt,
    },
    // Details from before the image paths have none.
    costumes: Object.fromEntries(
      Object.entries(costumes).map(([costumeId, costume]) => [
        costumeId,
        { images: costumeImages(noAssets, null), ...costume },
      ]),
    ),
    lastSeen: body.lastSeen ?? {
      builtAt: baseline.builtAt,
      masterVersion: baseline.masterVersion,
    },
  });
  if (!result.success)
    throw new DataValidationError(
      `removed card ${id} does not match its schema: ${z.prettifyError(result.error)}`,
    );
  return result.data;
}

/** Every file of one version, built from the master database. */
export function buildFiles(
  database: GameDatabase,
  context: BuildContext,
): BuiltFiles {
  const { masterVersion } = context;
  const envelope = { masterVersion, schemaVersion: DATA_SCHEMA_VERSION };
  const files = new Map<string, unknown>();
  const history = applyCardHistory(
    readCardList(database),
    context.history,
    context,
  );
  const resolve = context.assets ?? noAssets;
  const list = checked(
    payloadSchemas.CardList,
    {
      ...history.list,
      cards: history.list.cards.map((card) => ({
        ...card,
        images: keepImages(cardImages(resolve, card.assetId), card.images),
      })),
    },
    'the card list',
  );
  const skillIcons = skillEffectIcons(resolve);
  const artwork = cardArtwork(resolve);
  files.set(dataKeys.cards(masterVersion), { ...envelope, ...list });
  const listCards = new Map(list.cards.map((card) => [card.id, card]));
  for (const id of readCardDetailIndex(database).cardIds) {
    const read = readCardDetail(database, id);
    if (!read) throw new Error(`card ${id} is in the index but has no detail`);
    const detail: CardDetailPayload = {
      ...read,
      artwork,
      card: {
        ...read.card,
        addedAt: listCards.get(id)?.addedAt ?? null,
        images: listCards.get(id)?.images ?? read.card.images,
      },
      characterImages: memberImages(resolve, read.card.characterAssetId),
      costumes: Object.fromEntries(
        Object.entries(read.costumes).map(([costumeId, costume]) => [
          costumeId,
          { ...costume, images: costumeImages(resolve, costume.assetId) },
        ]),
      ),
      media: cardMedia(resolve, read.card.assetId, read.voiceAssetId),
      voices: read.voices.map(({ voiceAssetId, ...line }) => ({
        ...line,
        audio: cardVoice(resolve, voiceAssetId),
      })),
      skillIcons,
      obtain: context.gachas && cardObtain(context.gachas, id),
    };
    checked(payloadSchemas.CardDetail, detail, `card ${id}`);
    files.set(dataKeys.card(masterVersion, id), { ...envelope, ...detail });
  }
  const { groups, members, themes } = checked(
    payloadSchemas.Members,
    {
      groups: readMemberGroups(database),
      members: readCharacterList(database, resolve),
      themes: readMemberThemes(database, resolve),
    },
    'the members',
  );
  files.set(dataKeys.members(masterVersion), {
    ...envelope,
    groups,
    members,
    themes,
  });
  files.set(dataKeys.gachas(masterVersion), {
    ...envelope,
    ...checked(
      payloadSchemas.Gachas,
      { gachas: context.gachas ?? [] },
      'the gachas',
    ),
  });
  files.set(dataKeys.themes(masterVersion), {
    ...envelope,
    ...checked(payloadSchemas.Themes, buildThemes(themes), 'the themes'),
  });
  // Asset revisions exported before the rules of the songs and of the
  // members' pages have none of them.
  const optionalAssets: AssetResolver = (rule, id, variant) => {
    try {
      return resolve(rule, id, variant);
    } catch {
      return null;
    }
  };
  const music = buildMusic(
    readMusic(database),
    optionalAssets,
    (id) => context.charts?.get(id) ?? null,
  );
  files.set(dataKeys.music(masterVersion), {
    ...envelope,
    ...checked(payloadSchemas.MusicList, music.list, 'the music list'),
  });
  for (const [id, detail] of music.details)
    files.set(dataKeys.musicDetail(masterVersion, id), {
      ...envelope,
      ...checked(payloadSchemas.MusicDetail, detail, `music ${id}`),
    });
  for (const [key, preview] of music.previews) {
    const split = key.lastIndexOf('_');
    files.set(
      dataKeys.musicChart(
        masterVersion,
        key.slice(0, split),
        key.slice(split + 1),
      ),
      {
        ...envelope,
        ...checked(payloadSchemas.ChartPreview, preview, `chart ${key}`),
      },
    );
  }
  const characters = transformCharacters(database);
  const memberPages = readMemberPages(database, {
    cards: list.cards,
    characters,
    resolve: optionalAssets,
    songs: music.list.music,
  });
  for (const [id, { pictures, profile, voices }] of memberPages) {
    const what = `the page of member ${id}`;
    for (const [part, payload] of [
      ['pictures', checked(payloadSchemas.MemberPictures, pictures, what)],
      ['profile', checked(payloadSchemas.MemberProfile, profile, what)],
      ['voices', checked(payloadSchemas.MemberVoices, voices, what)],
    ] as const)
      files.set(dataKeys.memberPage(masterVersion, id, part), {
        ...envelope,
        ...payload,
      });
  }
  files.set(dataKeys.home(masterVersion), {
    ...envelope,
    ...checked(
      payloadSchemas.Home,
      buildHome(list.cards, characters, resolve, {
        now: Date.parse(context.builtAt),
        songs: music.list.music,
      }),
      'the home data',
    ),
  });
  files.set(dataKeys.search(masterVersion), {
    ...envelope,
    ...checked(
      payloadSchemas.SearchIndex,
      {
        documents: buildSearchDocuments({
          cards: list,
          groups,
          members,
          music: music.list.music,
        }),
      },
      'the search index',
    ),
  });
  const meta: Meta = {
    assetRevision: context.assetRevision,
    builtAt: context.builtAt,
    counts: {
      cards: list.cards.length,
      groups: groups.length,
      members: members.length,
      music: music.list.music.length,
    },
    gameLocales: [...gameLocales],
    masterVersion,
    rarityAnimation: artwork.rarityAnimation,
    schemaVersion: DATA_SCHEMA_VERSION,
    versionCode: context.versionCode,
  };
  files.set(dataKeys.meta(masterVersion), meta);
  return { carried: history.carried, files, meta, problems: music.problems };
}

/** `buildFiles` over the SQLite file at `path`. */
export async function buildFromSqlite(path: string, context: BuildContext) {
  const client = new DatabaseSync(path, { readOnly: true });
  try {
    return buildFiles(createGameDatabase(client), context);
  } finally {
    client.close();
  }
}

/** Checks the new version against the live one before anything is published. */
export function validateAgainst(meta: Meta, previous: Meta | undefined): void {
  if (meta.counts.cards === 0)
    throw new DataValidationError('the build produced no cards');
  if (previous && meta.counts.cards < previous.counts.cards)
    throw new DataValidationError(
      `card count dropped from ${previous.counts.cards} (${previous.masterVersion}) to ${meta.counts.cards}`,
    );
}

/**
 * Builds `data/{masterVersion}/` from `master/{masterVersion}/master.sqlite`,
 * validates it against the live version, uploads it, and only then moves
 * `data/current.json` and `data/versions.json` to it.
 */
export async function runDataBuild(
  deps: DataBuildDeps,
  options: DataBuildOptions,
): Promise<DataBuildResult> {
  const { masterVersion } = options;
  const masterDone = await readDone(deps, `master/${masterVersion}`);
  if (!masterDone)
    throw new Error(
      `master/${masterVersion}/_done.json is missing; master is not finished`,
    );
  const assetRevision =
    options.assetRevision !== undefined
      ? options.assetRevision
      : ((
          await readJson(
            deps.s3,
            deps.bucket,
            'assets/latest.json',
            latestAssetsSchema,
          )
        )?.revisionId ?? null);
  // An asset revision is exported again when the export rules change; the
  // key of that step tells the two exports apart.
  const assetsKey =
    assetRevision === null
      ? null
      : ((await readDone(deps, `assets/${assetRevision}`))?.key ??
        assetRevision);
  const key = dataKey(masterVersion, assetsKey, options.gachaRevision);
  const prefix = dataPrefix(masterVersion);
  const { replayed } = options;
  if (!replayed && (await readDone(deps, prefix))?.key === key) {
    deps.log('info', 'data is up to date', { key, step: 'data' });
    return { key, prefix, skipped: true };
  }

  return recordRun(
    deps,
    {
      inputs: { assetRevision: assetRevision ?? '', masterVersion },
      key,
      step: 'data',
    },
    async (run) => {
      const manifest = await run.stage('manifest', async () => {
        const found = await readJson(
          deps.s3,
          deps.bucket,
          `master/${masterVersion}/manifest.json`,
          masterManifestSchema,
        );
        if (!found)
          throw new Error(`master/${masterVersion}/manifest.json is missing`);
        return found;
      });
      const directory = await mkdtemp(join(tmpdir(), 'holodori-data-'));
      try {
        const path = join(directory, 'master.sqlite');
        await run.stage('download', async () => {
          const object = await deps.s3.get(
            deps.bucket,
            `master/${masterVersion}/master.sqlite`,
          );
          if (!object)
            throw new Error(`master/${masterVersion}/master.sqlite is missing`);
          await writeFile(path, object.body);
        });
        const builtAt = replayed?.builtAt ?? deps.now().toISOString();
        const current = await readJson(
          deps.s3,
          deps.bucket,
          dataKeys.current,
          currentSchema,
        );
        if (replayed && current && current.masterVersion !== masterVersion)
          throw new Error(
            `history can only be replayed for the live version, which is ${current.masterVersion}`,
          );
        // Dates and removed cards carry on from this version's own earlier
        // build, or else from the live version.
        const history = await run.stage('history', async () => {
          if (replayed) return replayed.baseline;
          // An older version that is built again has nothing to do with the
          // live one; only its own earlier build can tell its dates.
          const olderThanLive =
            current !== undefined &&
            current.masterVersion !== masterVersion &&
            ((
              await readJson(
                deps.s3,
                deps.bucket,
                dataKeys.versions,
                versionsSchema,
              )
            )?.versions.some(
              (entry) => entry.masterVersion === masterVersion,
            ) ??
              false);
          for (const version of new Set([
            masterVersion,
            ...(current && !olderThanLive ? [current.masterVersion] : []),
          ])) {
            const [list, built] = await Promise.all([
              readJson(
                deps.s3,
                deps.bucket,
                dataKeys.cards(version),
                z.unknown(),
              ),
              readJson(
                deps.s3,
                deps.bucket,
                dataKeys.meta(version),
                metaSchema,
              ),
            ]);
            if (list === undefined || !built) continue;
            return {
              builtAt: built.builtAt,
              list: parseBaselineList(list, `the card list of ${version}`),
              masterVersion: version,
            } satisfies CardHistoryBaseline;
          }
          return undefined;
        });
        // When the archive cannot be read, the build keeps the gachas of the
        // live version rather than publish a version without them.
        const gachas = await run.stage('gachas', async () => {
          if (!deps.gachas) return null;
          try {
            return await deps.gachas();
          } catch (error) {
            run.warn(
              `the gacha archive could not be read (${error instanceof Error ? error.message : String(error)}); keeping the gachas of ${current?.masterVersion ?? 'no version'}`,
            );
            const live = current
              ? await readJson(
                  deps.s3,
                  deps.bucket,
                  dataKeys.gachas(current.masterVersion),
                  z.looseObject({ gachas: payloadSchemas.Gachas.shape.gachas }),
                )
              : undefined;
            return live?.gachas ?? null;
          }
        });
        const assets = await run.stage('assets', async () => {
          if (assetRevision === null) return undefined;
          const key = `assets/${assetRevision}/index.json`;
          const found = await readJson(
            deps.s3,
            deps.bucket,
            key,
            assetIndexSchema,
          );
          if (!found) throw new Error(`${key} is missing`);
          // A rule the index lacks is a mistake here, not a missing image.
          const resolve: AssetResolver = (rule, id, variant = 'default') => {
            const ids = found.rules[rule];
            if (!ids) throw new Error(`asset rule ${rule} is not in ${key}`);
            return ids[id]?.[variant] ?? null;
          };
          return { found, resolve };
        });
        // The song charts the index lists, from the public assets bucket.
        const charts = await run.stage('charts', async () => {
          const ids = assets?.found.rules['music-chart'];
          const charts = new Map<string, string>();
          if (!ids || deps.assetsBucket === undefined) return charts;
          const entries = Object.entries(ids);
          let next = 0;
          const worker = async () => {
            while (next < entries.length) {
              const [id, variants] = entries[next++]!;
              const path = variants.default;
              if (!path) continue;
              const object = await deps.s3.get(deps.assetsBucket!, path);
              if (!object) throw new Error(`chart ${id} is missing at ${path}`);
              charts.set(id, new TextDecoder().decode(object.body));
            }
          };
          await Promise.all(Array.from({ length: 8 }, worker));
          return charts;
        });
        const {
          carried,
          files,
          meta,
          problems = [],
        } = await run.stage('build', async () =>
          deps.build(path, {
            assetRevision,
            ...(assets ? { assets: assets.resolve } : {}),
            builtAt,
            charts,
            gachas,
            ...(history ? { history } : {}),
            masterVersion,
            versionCode: manifest.app.versionCode,
          }),
        );
        for (const problem of problems) {
          run.warn(problem);
          deps.log('error', 'left out of the data', {
            error: problem,
            step: 'data',
          });
        }
        if (history && carried?.length)
          await run.stage('carry', async () => {
            const list = files.get(
              dataKeys.cards(masterVersion),
            ) as CardListPayload;
            for (const id of carried) {
              const detail = replayed
                ? replayed.details.get(id)
                : await readJson(
                    deps.s3,
                    deps.bucket,
                    dataKeys.card(history.masterVersion, id),
                    z.unknown(),
                  );
              if (detail === undefined)
                throw new Error(
                  `removed card ${id} has no detail in ${history.masterVersion}`,
                );
              files.set(dataKeys.card(masterVersion, id), {
                masterVersion,
                schemaVersion: DATA_SCHEMA_VERSION,
                ...carriedDetail(detail, list, history, id),
              });
            }
          });
        const previousMeta =
          current && current.masterVersion !== masterVersion
            ? await readJson(
                deps.s3,
                deps.bucket,
                dataKeys.meta(current.masterVersion),
                metaSchema,
              )
            : undefined;
        await run.stage('validate', async () =>
          validateAgainst(meta, previousMeta),
        );

        await run.stage('upload', async () => {
          const entries = [...files];
          let next = 0;
          const worker = async () => {
            while (next < entries.length) {
              const [fileKey, body] = entries[next++]!;
              await deps.s3.put(deps.bucket, fileKey, stableJson(body), json);
            }
          };
          await Promise.all(Array.from({ length: 8 }, worker));
        });
        await writeDone(deps, prefix, {
          key,
          ...(problems.length > 0 && { problems }),
          runId: run.record.runId,
          schemaVersion: DATA_SCHEMA_VERSION,
        });

        const next = await run.stage('publish', async () => {
          const versions: Versions = (await readJson(
            deps.s3,
            deps.bucket,
            dataKeys.versions,
            versionsSchema,
          )) ?? { schemaVersion: DATA_SCHEMA_VERSION, versions: [] };
          // Rebuilding an older version must not roll the live version back.
          if (
            current &&
            current.masterVersion !== masterVersion &&
            versions.versions.some(
              (entry) => entry.masterVersion === masterVersion,
            )
          ) {
            run.warn(
              `${masterVersion} is older than the live ${current.masterVersion}; current.json is left as it is`,
            );
            return current;
          }
          const published: Current = {
            assetRevision,
            builtAt,
            masterVersion,
            previous:
              current && current.masterVersion !== masterVersion
                ? current.masterVersion
                : (current?.previous ?? null),
            schemaVersion: DATA_SCHEMA_VERSION,
            versionCode: manifest.app.versionCode,
          };
          // Songs of the version live before; data built before the music
          // files has none.
          const previousMusic =
            history && history.masterVersion !== masterVersion
              ? (replayed?.music ??
                (await readJson(
                  deps.s3,
                  deps.bucket,
                  dataKeys.music(history.masterVersion),
                  songIdsSchema,
                )))
              : undefined;
          // Against the version live before; a rebuild keeps what its
          // earlier build recorded.
          const changes: null | VersionChanges =
            history && history.masterVersion !== masterVersion
              ? {
                  cards: cardChanges(
                    files.get(dataKeys.cards(masterVersion)) as CardListPayload,
                    history.list,
                  ),
                  music: previousMusic
                    ? musicChanges(
                        songIdsSchema.parse(
                          files.get(dataKeys.music(masterVersion)),
                        ),
                        previousMusic,
                      )
                    : null,
                }
              : (versions.versions.find(
                  (entry) => entry.masterVersion === masterVersion,
                )?.changes ?? null);
          versions.versions = [
            {
              assetRevision,
              builtAt,
              cards: meta.counts.cards,
              changes,
              masterVersion,
              music: meta.counts.music ?? null,
              versionCode: manifest.app.versionCode,
            },
            ...(replayed?.versions ??
              versions.versions.filter(
                (entry) =>
                  entry.masterVersion !== masterVersion ||
                  entry.assetRevision !== assetRevision,
              )),
          ];
          await deps.s3.put(
            deps.bucket,
            dataKeys.versions,
            stableJson(versions),
            json,
          );
          await deps.s3.put(
            deps.bucket,
            dataKeys.current,
            stableJson(published),
            json,
          );
          return published;
        });

        deps.log('info', 'data published', {
          assetRevision,
          cards: meta.counts.cards,
          files: files.size,
          key,
          masterVersion,
          step: 'data',
        });
        return {
          cards: meta.counts.cards,
          current: next,
          files: files.size,
          key,
          prefix,
          runId: run.record.runId,
          skipped: false as const,
        };
      } finally {
        await rm(directory, { force: true, recursive: true });
      }
    },
  );
}
