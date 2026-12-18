import type { MusicItem } from './music';

export type { MusicDetailResponse } from '@holodori/og/music';

/**
 * The four slides under the MV tab (P2MusicDetail 8): the 1st, 5th, 10th
 * and 15th, or as many as there are.
 */
export function slidePreviews(count: number): number[] {
  return [0, 4, 9, 14].filter((index) => index < count);
}

/**
 * The rows of "other songs" tables (P2MusicDetail 9): a solo song lists
 * its singer's other songs; a group song gets one table per singer. Songs
 * not released yet stay out, as on the list. Newest first (P2MemberSongs
 * 5); songs released together keep the game's order, last first.
 */
export function otherSongTables<
  T extends Pick<MusicItem, 'characterIds' | 'id' | 'order' | 'releasedAt'>,
>(
  song: Pick<MusicItem, 'characterIds' | 'id'>,
  songs: readonly T[],
  now: number,
): { characterId: string; songs: T[] }[] {
  const released = (item: Pick<MusicItem, 'releasedAt'>) =>
    item.releasedAt === null ? 0 : Date.parse(item.releasedAt);
  const shown = songs.filter(
    (item) =>
      item.id !== song.id &&
      (item.releasedAt === null || Date.parse(item.releasedAt) <= now),
  );
  return song.characterIds
    .map((characterId) => ({
      characterId,
      songs: shown
        .filter((item) => item.characterIds.includes(characterId))
        .sort((a, b) => released(b) - released(a) || b.order - a.order),
    }))
    .filter((table) => table.songs.length > 0);
}

/** The game's note groups as shares of the bar (P2MusicDetail 6). */
export function groupShares(groups: {
  flick: number;
  hold: number;
  tap: number;
}) {
  const total = groups.tap + groups.hold + groups.flick;
  const share = (value: number) => (total > 0 ? (value / total) * 100 : 0);
  return {
    flick: share(groups.flick),
    hold: share(groups.hold),
    tap: share(groups.tap),
  };
}
