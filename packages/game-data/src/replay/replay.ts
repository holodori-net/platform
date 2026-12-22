import type { log } from '@holodori/core';

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { BuildContext, BuiltFiles } from '../build.ts';
import type { CardListPayload } from '../model/cards/list-data.ts';

import { carriedDetail } from '../build.ts';
import { dataKeys, type VersionEntry } from '../files.ts';
import {
  cardChanges,
  type CardHistoryBaseline,
} from '../model/cards/history.ts';
import { musicChanges, type SongIds } from '../model/music.ts';

/** A master version of the past and where its tables are kept. */
export interface ReplayVersion {
  /** When the version was first published. */
  firstSeenAt: string;
  masterVersion: string;
  /** What the source needs to find the version's tables. */
  revision: string;
}

export interface ReplaySource {
  /**
   * Writes the version's master database into `directory`, which is empty
   * and removed afterwards.
   */
  materialize(
    version: ReplayVersion,
    directory: string,
  ): Promise<{ path: string; versionCode: number }>;
  /** Every version the source has, oldest first. */
  versions(): Promise<ReplayVersion[]>;
}

/**
 * What the builds of the earlier master versions leave for the build of
 * `masterVersion`: the same things a build otherwise reads from the bucket.
 */
export interface ReplayedHistory {
  /** The card list of the version before, when there is one. */
  baseline: CardHistoryBaseline | undefined;
  /** When the version itself was first published, if the source has it. */
  builtAt: string | undefined;
  /** The card detail files of the baseline, by card id. */
  details: ReadonlyMap<string, unknown>;
  /** The songs of the baseline. */
  music: SongIds | undefined;
  /** The earlier versions, newest first. */
  versions: VersionEntry[];
}

export interface ReplayDeps {
  build: (path: string, context: BuildContext) => Promise<BuiltFiles>;
  log: typeof log;
  source: ReplaySource;
}

/**
 * Builds every master version the source has before `masterVersion`, oldest
 * first, each on top of the one before, as if the data build had run when the
 * version was published. Nothing is uploaded: the result is the history the
 * build of `masterVersion` starts from.
 *
 * Versions the source lists after `masterVersion` are left out.
 */
export async function replayHistory(
  deps: ReplayDeps,
  masterVersion: string,
): Promise<ReplayedHistory> {
  const all = await deps.source.versions();
  const index = all.findIndex(
    (version) => version.masterVersion === masterVersion,
  );
  const earlier = index === -1 ? all : all.slice(0, index);
  let baseline: CardHistoryBaseline | undefined;
  let details = new Map<string, unknown>();
  let music: SongIds | undefined;
  const versions: VersionEntry[] = [];
  for (const version of earlier) {
    const directory = await mkdtemp(join(tmpdir(), 'holodori-replay-'));
    try {
      const { path, versionCode } = await deps.source.materialize(
        version,
        directory,
      );
      const { carried, files, meta } = await deps.build(path, {
        assetRevision: null,
        builtAt: version.firstSeenAt,
        // Only the live version says where its cards come from.
        gachas: null,
        ...(baseline ? { history: baseline } : {}),
        masterVersion: version.masterVersion,
        versionCode,
      });
      const list = files.get(
        dataKeys.cards(version.masterVersion),
      ) as CardListPayload;
      const next = new Map<string, unknown>();
      for (const card of list.cards) {
        const built = files.get(dataKeys.card(version.masterVersion, card.id));
        if (built !== undefined) next.set(card.id, built);
      }
      for (const id of (baseline && carried) || [])
        next.set(id, carriedDetail(details.get(id), list, baseline!, id));
      const songs = files.get(dataKeys.music(version.masterVersion)) as SongIds;
      const changes =
        baseline && music
          ? {
              cards: cardChanges(list, baseline.list),
              music: musicChanges(songs, music),
            }
          : null;
      versions.unshift({
        assetRevision: null,
        builtAt: version.firstSeenAt,
        cards: meta.counts.cards,
        changes,
        masterVersion: version.masterVersion,
        music: songs.music.length,
        versionCode,
      });
      deps.log('info', 'replayed a master version', {
        added: changes?.cards.added.length ?? 0,
        cards: meta.counts.cards,
        firstSeenAt: version.firstSeenAt,
        masterVersion: version.masterVersion,
        removed: changes?.cards.removed.length ?? 0,
        step: 'data',
      });
      baseline = {
        builtAt: version.firstSeenAt,
        list,
        masterVersion: version.masterVersion,
      };
      details = next;
      music = songs;
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  }
  return {
    baseline,
    builtAt: all[index]?.firstSeenAt,
    details,
    music,
    versions,
  };
}
