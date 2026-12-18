import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

import type { ReplaySource, ReplayVersion } from './replay.ts';

import { sqliteFromTables } from './tables.ts';

/**
 * The public repository that has kept every master version as JSON tables
 * since 2026-07-25, one commit per publication (the versions before
 * 2026-09-03 were backfilled in the same layout).
 */
export const DEFAULT_MIRROR_REPOSITORY = 'holodori-net/android-database';

const commitsSchema = z.array(
  z.object({
    commit: z.object({
      committer: z.object({ date: z.iso.datetime({ offset: true }) }),
      message: z.string(),
    }),
    sha: z.string().regex(/^[0-9a-f]{40}$/),
  }),
);
const reportSchema = z.object({
  app: z.object({ versionCode: z.number().int() }),
});

const published = /^chore\(data\): publish ([A-Za-z0-9._-]+)$/;
const headers = { 'user-agent': 'holodori' };

async function get(fetch: typeof globalThis.fetch, url: string) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`GET ${url} answered ${response.status}`);
  return response;
}

/**
 * The master versions the mirror published, oldest first, each at the commit
 * that first had it.
 */
export async function listMirrorVersions(
  fetch: typeof globalThis.fetch,
  repository: string,
): Promise<ReplayVersion[]> {
  const commits: z.infer<typeof commitsSchema> = [];
  for (let page = 1; ; page++) {
    const response = await get(
      fetch,
      `https://api.github.com/repos/${repository}/commits?per_page=100&page=${page}`,
    );
    const batch = commitsSchema.parse(await response.json());
    commits.push(...batch);
    if (batch.length < 100) break;
  }
  const versions = new Map<string, ReplayVersion>();
  // Newest first from the API; the oldest commit of a version wins.
  for (const { commit, sha } of commits.reverse()) {
    const masterVersion = published.exec(commit.message.split('\n')[0]!)?.[1];
    if (!masterVersion || versions.has(masterVersion)) continue;
    versions.set(masterVersion, {
      firstSeenAt: new Date(commit.committer.date).toISOString(),
      masterVersion,
      revision: sha,
    });
  }
  return [...versions.values()];
}

/** Reads the history of master versions from the mirror repository on GitHub. */
export function createMirrorSource(
  deps: { fetch: typeof globalThis.fetch },
  repository = DEFAULT_MIRROR_REPOSITORY,
): ReplaySource {
  return {
    async materialize(version, directory) {
      const tree = join(directory, 'tree');
      const archive = join(directory, 'tree.tar.gz');
      await mkdir(tree);
      try {
        const response = await get(
          deps.fetch,
          `https://codeload.github.com/${repository}/tar.gz/${version.revision}`,
        );
        await writeFile(archive, new Uint8Array(await response.arrayBuffer()));
        await promisify(execFile)('tar', [
          '-xzf',
          archive,
          '-C',
          tree,
          '--strip-components=1',
        ]);
        const path = join(directory, 'master.sqlite');
        sqliteFromTables(tree, path);
        const report = reportSchema.parse(
          JSON.parse(await readFile(join(tree, 'report.json'), 'utf8')),
        );
        return { path, versionCode: report.app.versionCode };
      } finally {
        await rm(tree, { force: true, recursive: true });
        await rm(archive, { force: true });
      }
    },
    versions: () => listMirrorVersions(deps.fetch, repository),
  };
}
