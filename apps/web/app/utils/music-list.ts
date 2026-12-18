import type {
  MusicCategory,
  MusicObtain,
  MusicSingerType,
} from '@holodori/game-data/model/music';
import type { LocationQuery } from 'vue-router';

import {
  difficulties,
  type Difficulty,
  type EfficiencyKey,
  efficiencyKeys,
  efficiencyValue,
  type MusicItem,
} from './music.ts';

// The music list's filters, sort and search (P2Music, P2MusicFilters): what
// the URL holds, which songs pass, and in which order.

export const categoryKeys = [
  'original',
  'cover',
] as const satisfies readonly MusicCategory[];
export const singerTypeKeys = [
  'solo',
  'group',
  'all',
] as const satisfies readonly MusicSingerType[];
export const obtainKeys = [
  'free',
  'memberQuest',
  'mainQuest',
  'shop',
] as const satisfies readonly MusicObtain[];
/** 譜面: a tempo change (BPM 變速) and a scroll speed change in any chart. */
export const chartKeys = ['tempo', 'scroll'] as const;
export type ChartKey = (typeof chartKeys)[number];
/** MV: a music video, a live video, or neither (no in-game MV). */
export const mvKeys = ['mv', 'live', 'none'] as const;
export type MvKey = (typeof mvKeys)[number];
/** 直播設定: plays normally or is muted in the game's streamer mode. */
export const streamKeys = ['normal', 'muted'] as const;
export type StreamKey = (typeof streamKeys)[number];

/**
 * Sorts in the menu's order (P2MusicFilters 7): the song's own figures, then
 * the ones of one difficulty, which share the menu's difficulty switch.
 */
export const musicSortKeys = [
  'released',
  'order',
  'title',
  'length',
  'bpm',
  'level',
  'notes',
  'nps',
  ...efficiencyKeys,
] as const;
export type MusicSortKey = (typeof musicSortKeys)[number];
export type MusicDirection = 'asc' | 'desc';
/** The sorts that read one difficulty's chart. */
export const difficultySortKeys = [
  'level',
  'notes',
  'nps',
  ...efficiencyKeys,
] as const satisfies readonly MusicSortKey[];
export const isDifficultySort = (sort: MusicSortKey) =>
  (difficultySortKeys as readonly string[]).includes(sort);
export const isEfficiencySort = (sort: MusicSortKey): sort is EfficiencyKey =>
  (efficiencyKeys as readonly string[]).includes(sort);

/** Titles and the game order ascend; dates and figures descend. */
export const defaultMusicDirection = (sort: MusicSortKey): MusicDirection =>
  sort === 'title' || sort === 'order' ? 'asc' : 'desc';

export type LevelRanges = Partial<Record<Difficulty, [number, number]>>;

export interface MusicFilters {
  /** Main BPM range; null for any. */
  bpm: [number, number] | null;
  cat: MusicCategory[];
  chart: ChartKey[];
  /** Singers, by member id. */
  chr: string[];
  /** The difficulty the difficulty sorts read. */
  diff: Difficulty;
  dir: MusicDirection;
  /** Level range per difficulty; a song passes when any of them holds. */
  lv: LevelRanges;
  mv: MvKey[];
  obtain: MusicObtain[];
  q: string;
  singer: MusicSingerType[];
  sort: MusicSortKey;
  stream: StreamKey[];
}

export type MusicFilterKey =
  | 'bpm'
  | 'cat'
  | 'chart'
  | 'chr'
  | 'lv'
  | 'mv'
  | 'obtain'
  | 'singer'
  | 'stream';

export const emptyMusicFilters = (): MusicFilters => ({
  bpm: null,
  cat: [],
  chart: [],
  chr: [],
  diff: 'expert',
  dir: 'desc',
  lv: {},
  mv: [],
  obtain: [],
  q: '',
  singer: [],
  sort: 'released',
  stream: [],
});

const list = (value: LocationQuery[string] | undefined) =>
  (Array.isArray(value) ? value.join(',') : (value ?? ''))
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
const pick = <T extends string>(
  value: LocationQuery[string] | undefined,
  keys: readonly T[],
): T[] => {
  const picked = list(value).filter((item): item is T =>
    (keys as readonly string[]).includes(item),
  );
  return keys.filter((key) => picked.includes(key));
};
/** "26-28" → [26, 28], ordered; null when it is not a range of integers. */
function range(value: string): [number, number] | null {
  const match = /^(\d{1,3})-(\d{1,3})$/.exec(value);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  return a <= b ? [a, b] : [b, a];
}

/** `chr-00030` → `30`, the member id the URLs use. */
const memberUrlId = (id: string) => String(Number(id.replace(/^chr-/, '')));
const memberIdFromUrl = (value: string) =>
  /^\d+$/.test(value) ? `chr-${value.padStart(5, '0')}` : undefined;

export function parseMusicFilters(query: LocationQuery): MusicFilters {
  const sort = musicSortKeys.find((key) => key === query.sort) ?? 'released';
  const dir =
    query.dir === 'asc' || query.dir === 'desc'
      ? query.dir
      : defaultMusicDirection(sort);
  const diff =
    difficulties.find((key) => key === query.diff) ??
    ('expert' satisfies Difficulty);
  const lv: LevelRanges = {};
  for (const item of list(query.lv)) {
    const [key, value = ''] = item.split('.');
    const difficulty = difficulties.find((name) => name === key);
    const levels = range(value);
    if (difficulty && levels) lv[difficulty] = levels;
  }
  const bpm = typeof query.bpm === 'string' ? range(query.bpm) : null;
  return {
    bpm,
    cat: pick(query.cat, categoryKeys),
    chart: pick(query.chart, chartKeys),
    chr: list(query.chr).flatMap((value) => {
      const id = memberIdFromUrl(value);
      return id ? [id] : [];
    }),
    diff,
    dir,
    lv,
    mv: pick(query.mv, mvKeys),
    obtain: pick(query.obtain, obtainKeys),
    q: typeof query.q === 'string' ? query.q : '',
    singer: pick(query.singer, singerTypeKeys),
    sort,
    stream: pick(query.stream, streamKeys),
  };
}

/** The query for `filters`; defaults are left out, so plain URLs stay clean. */
export function musicFiltersQuery(
  filters: MusicFilters,
): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.q.trim()) query.q = filters.q;
  if (filters.chr.length) query.chr = filters.chr.map(memberUrlId).join(',');
  const levels = difficulties.flatMap((key) => {
    const levels = filters.lv[key];
    return levels ? [`${key}.${levels[0]}-${levels[1]}`] : [];
  });
  if (levels.length) query.lv = levels.join(',');
  if (filters.cat.length) query.cat = filters.cat.join(',');
  if (filters.singer.length) query.singer = filters.singer.join(',');
  if (filters.obtain.length) query.obtain = filters.obtain.join(',');
  if (filters.chart.length) query.chart = filters.chart.join(',');
  if (filters.bpm) query.bpm = `${filters.bpm[0]}-${filters.bpm[1]}`;
  if (filters.mv.length) query.mv = filters.mv.join(',');
  if (filters.stream.length) query.stream = filters.stream.join(',');
  if (filters.sort !== 'released') query.sort = filters.sort;
  if (filters.dir !== defaultMusicDirection(filters.sort))
    query.dir = filters.dir;
  if (filters.diff !== 'expert') query.diff = filters.diff;
  return query;
}

/** Whether a song changes its tempo (a BPM range). */
export const hasTempoChange = (song: MusicItem) => song.bpm?.variable === true;
/** Whether any chart of a song changes its scroll speed. */
export const hasScrollChange = (song: MusicItem) =>
  difficulties.some(
    (key) => (song.difficulties[key].stats?.scrollChanges ?? 0) > 0,
  );
export function mvKey(song: MusicItem): MvKey[] {
  if (!song.mv.mv && !song.mv.live) return ['none'];
  return [
    ...(song.mv.mv ? ['mv' as const] : []),
    ...(song.mv.live ? ['live' as const] : []),
  ];
}
export const streamKey = (song: MusicItem): StreamKey =>
  song.streamingMute ? 'muted' : 'normal';
export const chartKeysOf = (song: MusicItem): ChartKey[] => [
  ...(hasTempoChange(song) ? ['tempo' as const] : []),
  ...(hasScrollChange(song) ? ['scroll' as const] : []),
];

/** Whether any level range is set. */
export const levelFilterActive = (lv: LevelRanges) =>
  difficulties.some((key) => lv[key] !== undefined);

/** Lower-cased, width-folded text for matching ("Ｍｉｋｏ" finds "miko"). */
export const normalizeSearch = (text: string) =>
  text.normalize('NFKC').toLowerCase();

/** What `matchesMusic` needs besides the song. */
export interface MusicMatchContext {
  /** Search text by song id (normalized); a song without one never matches a keyword. */
  searchText: Readonly<Record<string, string>>;
}

/** Whether `song` passes every filter except `skip` (for per-option counts). */
export function matchesMusic(
  song: MusicItem,
  filters: MusicFilters,
  context: MusicMatchContext,
  skip?: MusicFilterKey,
): boolean {
  const tokens = normalizeSearch(filters.q).split(/\s+/u).filter(Boolean);
  if (tokens.length) {
    const text = context.searchText[song.id] ?? '';
    if (!tokens.every((token) => text.includes(token))) return false;
  }
  if (skip !== 'chr' && filters.chr.length)
    if (!song.characterIds.some((id) => filters.chr.includes(id))) return false;
  if (skip !== 'lv' && levelFilterActive(filters.lv)) {
    const passes = difficulties.some((key) => {
      const levels = filters.lv[key];
      const level = song.difficulties[key].level;
      return levels !== undefined && level >= levels[0] && level <= levels[1];
    });
    if (!passes) return false;
  }
  if (skip !== 'cat' && filters.cat.length)
    if (!filters.cat.includes(song.category)) return false;
  if (skip !== 'singer' && filters.singer.length)
    if (!filters.singer.includes(song.singerType)) return false;
  if (skip !== 'obtain' && filters.obtain.length)
    if (!filters.obtain.includes(song.obtain)) return false;
  if (skip !== 'chart' && filters.chart.length)
    if (!chartKeysOf(song).some((key) => filters.chart.includes(key)))
      return false;
  if (skip !== 'bpm' && filters.bpm) {
    const main = song.bpm?.main;
    if (
      main === undefined ||
      Math.round(main) < filters.bpm[0] ||
      Math.round(main) > filters.bpm[1]
    )
      return false;
  }
  if (skip !== 'mv' && filters.mv.length)
    if (!mvKey(song).some((key) => filters.mv.includes(key))) return false;
  if (skip !== 'stream' && filters.stream.length)
    if (!filters.stream.includes(streamKey(song))) return false;
  return true;
}

/** The song's release time; songs from launch come first. */
const releasedTime = (song: MusicItem) =>
  song.atLaunch || !song.releasedAt ? 0 : Date.parse(song.releasedAt);

/**
 * The value a sort compares; null sorts last whichever the direction (a
 * chart the asset revision lacks has no figures).
 */
function sortValue(
  song: MusicItem,
  sort: MusicSortKey,
  difficulty: Difficulty,
): null | number {
  const data = song.difficulties[difficulty];
  switch (sort) {
    case 'bpm':
      return song.bpm?.main ?? null;
    case 'length':
      return song.length;
    case 'level':
      // The same level goes by the note count.
      return data.level * 100_000 + data.notes;
    case 'notes':
      return data.notes;
    case 'nps':
      return data.stats?.averageNps ?? null;
    case 'order':
      return song.order;
    case 'released':
      return releasedTime(song);
    case 'title':
      return null;
    default:
      return efficiencyValue(data.efficiency, sort);
  }
}

/**
 * Sorts in place. Ties go by the release time (newest first), then the
 * game order, so the result is stable. `collator` compares titles in the
 * game's language.
 */
export function sortMusic(
  songs: MusicItem[],
  filters: Pick<MusicFilters, 'diff' | 'dir' | 'sort'>,
  collator: Intl.Collator,
): MusicItem[] {
  const { diff, dir, sort } = filters;
  const sign = dir === 'asc' ? 1 : -1;
  const values = new Map(
    songs.map((song) => [song.id, sortValue(song, sort, diff)]),
  );
  return songs.sort((a, b) => {
    let order = 0;
    if (sort === 'title') order = collator.compare(a.title, b.title) * sign;
    else {
      const x = values.get(a.id) ?? null;
      const y = values.get(b.id) ?? null;
      if (x === null || y === null) {
        if (x !== y) return x === null ? 1 : -1;
      } else order = (x - y) * sign;
    }
    return (
      order ||
      releasedTime(b) - releasedTime(a) ||
      b.order - a.order ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  });
}

/** Counts per value among `songs`: how many songs each option would keep. */
export function countBy<T>(
  songs: readonly MusicItem[],
  values: (song: MusicItem) => readonly T[],
): Map<T, number> {
  const counts = new Map<T, number>();
  for (const song of songs)
    for (const value of values(song))
      counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

/**
 * The text a keyword is matched against: titles (with the Japanese title
 * and its reading), the singer credit, the singers' names and the credits,
 * in every game language given.
 */
export function musicSearchText(
  versions: readonly (readonly MusicItem[])[],
  memberNames: (id: string) => readonly string[],
): Record<string, string> {
  const parts = new Map<string, Set<string>>();
  for (const songs of versions)
    for (const song of songs) {
      let set = parts.get(song.id);
      if (!set) parts.set(song.id, (set = new Set()));
      for (const value of [
        song.title,
        song.titleJa,
        song.titleRubyJa,
        song.singer,
        song.credits.lyricist,
        song.credits.composer,
        song.credits.arranger,
        ...song.characterIds.flatMap(memberNames),
      ])
        if (value) set.add(normalizeSearch(value.trim()));
    }
  return Object.fromEntries(
    [...parts].map(([id, set]) => [id, [...set].join('\n')]),
  );
}

/** Songs per level of one difficulty, lowest to highest level. */
export function levelHistogram(
  songs: readonly MusicItem[],
  difficulty: Difficulty,
): Map<number, number> {
  return countBy(songs, (song) => [song.difficulties[difficulty].level]);
}

/** The lowest and highest level of each difficulty among `songs`. */
export function levelBounds(
  songs: readonly MusicItem[],
): Record<Difficulty, [number, number]> {
  return Object.fromEntries(
    difficulties.map((key) => {
      const levels = songs.map((song) => song.difficulties[key].level);
      return [
        key,
        levels.length ? [Math.min(...levels), Math.max(...levels)] : [1, 1],
      ];
    }),
  ) as Record<Difficulty, [number, number]>;
}

/** The lowest and highest main BPM among `songs`, rounded. */
export function bpmBounds(songs: readonly MusicItem[]): [number, number] {
  const values = songs.flatMap((song) =>
    song.bpm ? [Math.round(song.bpm.main)] : [],
  );
  return values.length ? [Math.min(...values), Math.max(...values)] : [60, 300];
}
