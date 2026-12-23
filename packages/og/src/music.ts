import type {
  MusicDetailPayload,
  MusicDifficulty,
  MusicListItem,
} from '@holodori/game-data/model/music';

import type { Projected } from './api.ts';

/** A song as `GET /music` returns it for one game locale. */
export type MusicItem = Projected<MusicListItem>;

/** `GET /music/{id}` for one game locale. */
export type MusicDetailResponse = Projected<MusicDetailPayload> & {
  assetRevision: null | string;
  masterVersion: string;
};

export const difficulties = [
  'easy',
  'normal',
  'hard',
  'expert',
] as const satisfies readonly MusicDifficulty[];
export type Difficulty = (typeof difficulties)[number];

/** "2:24". */
export function formatLength(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** "BPM 140", or the range "BPM 102–136" when the song changes tempo. */
export function formatBpm(bpm: MusicItem['bpm']): null | string {
  if (!bpm) return null;
  return bpm.variable
    ? `BPM ${round(bpm.min)}–${round(bpm.max)}`
    : `BPM ${round(bpm.main)}`;
}
const round = (value: number) => Math.round(value);

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
/** "1,213". */
export const formatInteger = (value: number) => integer.format(value);

/** Whether a song is playable by `now`: upcoming songs stay off the list. */
export function isReleased(
  song: Pick<MusicItem, 'atLaunch' | 'releasedAt'>,
  now: number,
): boolean {
  if (song.atLaunch || !song.releasedAt) return true;
  return Date.parse(song.releasedAt) <= now;
}

/**
 * The newest songs for the list preview (P2OgMusic), newest release first
 * (launch songs last, then by game order), and the latest batch: when it
 * opened and how many songs opened then.
 */
export function newestMusic(songs: readonly MusicItem[], shown = 5) {
  const time = (song: MusicItem) =>
    song.atLaunch || !song.releasedAt ? 0 : Date.parse(song.releasedAt);
  const sorted = [...songs].sort(
    (a, b) => time(b) - time(a) || b.order - a.order,
  );
  const first = sorted[0];
  const latest = first && time(first) > 0 ? first.releasedAt : null;
  return {
    batch: latest
      ? {
          count: songs.filter(
            (song) => song.releasedAt === latest && !song.atLaunch,
          ).length,
          releasedAt: latest,
        }
      : null,
    songs: sorted.slice(0, shown),
  };
}
