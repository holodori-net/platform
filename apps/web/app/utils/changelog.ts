/** One version of the data, as `GET /versions` lists it. */
export interface VersionEntry {
  builtAt: string;
  cards: number;
  changes: null | {
    cards: { added: string[]; changed: string[]; removed: string[] };
    /** Null when the songs were not compared. */
    music: null | { added: string[]; removed: string[] };
  };
  masterVersion: string;
  /** How many songs the version has; null when it was not recorded. */
  music: null | number;
}

export interface VersionsResponse {
  nextCursor: null | string;
  versions: VersionEntry[];
}

export type ChangeKind =
  'added' | 'changed' | 'removed' | 'songsAdded' | 'songsRemoved';

export interface ChangeGroup {
  ids: string[];
  kind: ChangeKind;
}

/** Whether a group lists songs; the others list cards. */
export const isSongGroup = ({ kind }: ChangeGroup) =>
  kind === 'songsAdded' || kind === 'songsRemoved';

/**
 * The changes of a version worth a row each, in reading order.
 * @param entry - The version.
 * @returns The non-empty groups; `null` when the version recorded no
 *   comparison at all, which is not the same as having changed nothing.
 */
export function changeGroups(entry: VersionEntry): ChangeGroup[] | null {
  if (!entry.changes) return null;
  const { cards, music } = entry.changes;
  return (
    [
      { ids: cards.added, kind: 'added' },
      { ids: music?.added ?? [], kind: 'songsAdded' },
      { ids: cards.changed, kind: 'changed' },
      { ids: cards.removed, kind: 'removed' },
      { ids: music?.removed ?? [], kind: 'songsRemoved' },
    ] satisfies ChangeGroup[]
  ).filter((group) => group.ids.length > 0);
}

/**
 * Every card and song the versions mention.
 * @param versions - The versions.
 * @returns The ids, each once.
 */
export function changedIds(versions: VersionEntry[]): {
  cards: Set<string>;
  songs: Set<string>;
} {
  const cards = new Set<string>();
  const songs = new Set<string>();
  for (const entry of versions) {
    for (const group of changeGroups(entry) ?? []) {
      const ids = isSongGroup(group) ? songs : cards;
      for (const id of group.ids) ids.add(id);
    }
  }
  return { cards, songs };
}

/**
 * Whether the changelog shows a version: it changed something visible, or
 * it recorded no comparison (the first version). Versions whose every list
 * is empty stay in `GET /versions` but are left out of the page.
 * @param entry - The version.
 */
export function isShown(entry: VersionEntry): boolean {
  const groups = changeGroups(entry);
  return groups === null || groups.length > 0;
}

/**
 * Reads pages of versions until enough of them are shown, so a page of the
 * changelog is never left near empty by versions that changed nothing.
 * @param read - Reads one page from a cursor (`undefined` for the first).
 * @param cursor - Where to start.
 * @param wanted - How many shown versions are enough.
 * @param pages - The most pages read at once.
 * @returns The shown versions read, and the cursor after the last page.
 */
export async function readShown(
  read: (cursor: string | undefined) => Promise<VersionsResponse>,
  cursor?: string,
  wanted = 20,
  pages = 10,
): Promise<VersionsResponse> {
  const versions: VersionEntry[] = [];
  let next: null | string | undefined = cursor;
  for (let page = 0; page < pages; page++) {
    const response = await read(next ?? undefined);
    versions.push(...response.versions.filter(isShown));
    next = response.nextCursor;
    if (!next || versions.length >= wanted) break;
  }
  return { nextCursor: next ?? null, versions };
}
