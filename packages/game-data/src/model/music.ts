import type { ChartPreview } from '../charts/preview.ts';
import type { MusicSource } from '../source/music.ts';
import type { AssetResolver } from './assets.ts';
import type { LocalizedText } from './localized-text.ts';

import { chartPreview } from '../charts/preview.ts';
import {
  type ChartScoring,
  chartScoring,
  LIST_SKILL_MS,
  scoreEfficiency,
  songCoefficient,
  type WeightClass,
  weightedCounts,
} from '../charts/scoring.ts';
import { chartStats } from '../charts/stats.ts';
import { type Chart, chartDifficulties, parseSus } from '../charts/sus.ts';
import { gameLocales } from '../language.ts';
import { difficultyTypes } from '../source/music.ts';

export type MusicDifficulty = (typeof chartDifficulties)[number];
export const musicDifficulties = chartDifficulties;

export type MusicCategory = 'cover' | 'original';
export type MusicSingerType = 'all' | 'group' | 'solo';
/**
 * How a song is unlocked: free from the start, by clearing a member's
 * holomem quest or a main story quest, or in the shop.
 */
export type MusicObtain = 'free' | 'mainQuest' | 'memberQuest' | 'shop';

/** Counts of the weight classes `[t, f, r]` (see `charts/scoring.ts`). */
export type ClassCounts = [number, number, number];

export interface MusicChartStats {
  averageNps: number;
  /** Gold notes. */
  criticalNotes: number;
  /** The game's three note groups (音符數量詳情); they add up to the combo. */
  groups: { flick: number; hold: number; tap: number };
  /** Seconds from the song start to the last note. */
  lastNote: number;
  peakNps: number;
  scrollChanges: number;
}

/** The fixed-condition score figures of the list (see `scoreEfficiency`). */
export interface MusicEfficiency {
  chartCoefficient: number;
  comboBonus: number;
  /** Weighted classes of the whole chart. */
  counts: ClassCounts;
  /** The fever range and its counts; null without one. */
  fever: null | { counts: ClassCounts; end: number; start: number };
  feverShare: null | number;
  multiplier: number;
  score: number;
  /** Each skill window of `LIST_SKILL_MS` and its counts. */
  skills: { counts: ClassCounts; start: number }[];
  skillShare: number;
  songCoefficient: number;
}

export interface MusicDifficultyData {
  /** The chart's score coefficient (`score_coefficient_permyriad_multiply` / 10000). */
  chartCoefficient: number;
  /** Null when the asset revision has no chart for it. */
  efficiency: MusicEfficiency | null;
  level: number;
  /** Full-combo count. */
  notes: number;
  stats: MusicChartStats | null;
}

export interface MusicBpm {
  main: number;
  max: number;
  min: number;
  /** Segments of at least a second, in seconds; see `ChartStats.bpm`. */
  segments: { bpm: number; end: null | number; start: number }[];
  variable: boolean;
}

export interface MusicListItem {
  /** True for the songs the game had at launch (their start time is a placeholder). */
  atLaunch: boolean;
  /**
   * Stored path of the song audio (the whole song): the AAC (MP4) copy,
   * which Safari seeks in exactly, or the FLAC when the revision has none.
   */
  audio: null | string;
  bpm: MusicBpm | null;
  category: MusicCategory;
  characterIds: string[];
  chorus: null | { end: number; start: number };
  copyright: null | string;
  credits: {
    arranger: null | LocalizedText;
    composer: null | LocalizedText;
    lyricist: null | LocalizedText;
  };
  difficulties: Record<MusicDifficulty, MusicDifficultyData>;
  id: string;
  images: { jacket: null | string; jacketThumbnail: null | string };
  /** Length of the song in seconds (`playing_seconds`). */
  length: number;
  /** Which kinds of movie the game has for the song. */
  mv: { live: boolean; mv: boolean; slides: number };
  obtain: MusicObtain;
  order: number;
  releasedAt: null | string;
  singer: null | LocalizedText;
  singerType: MusicSingerType;
  /** Muted while the game's streamer mode is on. */
  streamingMute: boolean;
  title: LocalizedText;
  /** The Japanese title and its reading, whatever the locale. */
  titleJa: string;
  titleRubyJa: string;
  /** The unlock condition of quest songs. */
  unlock: null | LocalizedText;
  youtubeUrl: null | string;
}

export interface MusicListPayload {
  music: MusicListItem[];
}

/** What `musicChanges` compares of a music list. */
export interface SongIds {
  music: { id: string }[];
}

export interface MusicMedia {
  live: null | { thumbnail: null | string; video: null | string };
  mv: null | { thumbnail: null | string; video: null | string };
  slides: { image: null | string; thumbnail: null | string }[];
}

export interface MusicDetailPayload {
  media: MusicMedia;
  music: MusicListItem;
  /** Every combo event of each chart, for the score efficiency section. */
  scoring: Record<MusicDifficulty, ChartScoring | null>;
}

const categories: Record<number, MusicCategory> = { 1: 'original', 2: 'cover' };
const singerTypes: Record<number, MusicSingerType> = {
  1: 'solo',
  2: 'group',
  3: 'all',
};
const RELEASE_TYPE_SHOP = 2;
const RELEASE_TYPE_REWARD = 3;
/** Songs from launch have this placeholder start (2023-01-01 00:00 JST). */
const LAUNCH_PLACEHOLDER = Date.UTC(2023, 0, 1);

const round = (value: number, digits: number) =>
  Math.round(value * 10 ** digits) / 10 ** digits;

const classCounts = (counts: Record<WeightClass, number>): ClassCounts => [
  counts.t,
  counts.f,
  counts.r,
];

/** The songs of the build: their list items, details and chart previews. */
export interface BuiltMusic {
  details: Map<string, MusicDetailPayload>;
  list: MusicListPayload;
  /** Chart previews by `{musicId}_{difficulty}`. */
  previews: Map<string, ChartPreview>;
  /** Why a chart was left out, one message per chart. */
  problems: string[];
}

/**
 * More unreadable charts than this fail the build: then the game changed its
 * charts as a whole, and the live data is better than songs without charts.
 */
const MAX_UNREADABLE_CHARTS = 20;

/**
 * Builds the music files. `charts` gives the text of a chart by
 * `{musicId}_{difficulty}`, or null when the asset revision has none. A chart
 * that cannot be read (the game extends the format now and then) counts as
 * missing and is named in `problems`, so it does not hold back the rest.
 */
export function buildMusic(
  source: MusicSource,
  resolve: AssetResolver,
  charts: (id: string) => null | string,
): BuiltMusic {
  /**
   * The text in every locale, a missing locale falling back to Japanese,
   * then English, then any; null when no locale has it (the game leaves
   * some credits empty).
   */
  const text = (id: null | string): LocalizedText | null => {
    if (id === null) return null;
    const found = (locale: string) => source.langs.get(locale)?.get(id);
    const fallback =
      found('jpn') ??
      found('eng') ??
      gameLocales.map(found).find((value) => value !== undefined);
    if (fallback === undefined) return null;
    return Object.fromEntries(
      gameLocales.map((locale) => [locale, found(locale) ?? fallback]),
    ) as LocalizedText;
  };
  const required = (id: string): LocalizedText => {
    const texts = text(id);
    if (!texts) throw new Error(`LangMusic has no text for ${id}`);
    return texts;
  };

  const list: MusicListItem[] = [];
  const details = new Map<string, MusicDetailPayload>();
  const previews = new Map<string, ChartPreview>();
  const problems: string[] = [];
  for (const song of [...source.songs].sort((a, b) => a.order - b.order)) {
    if (song.isTutorial) continue;
    const difficulties = {} as Record<MusicDifficulty, MusicDifficultyData>;
    const scoring = {} as Record<MusicDifficulty, ChartScoring | null>;
    let bpm: MusicBpm | null = null;
    for (const [type, difficulty] of Object.entries(difficultyTypes)) {
      const row = source.difficulties.find(
        (item) =>
          item.musicId === song.id && item.difficultyType === Number(type),
      );
      const chartRow = source.charts.find(
        (item) =>
          item.musicId === song.id && item.difficultyType === Number(type),
      );
      if (!row || !chartRow)
        throw new Error(`${song.id} has no ${difficulty} difficulty`);
      const raw = charts(`${song.id}_${difficulty}`);
      let chart: Chart | null = null;
      if (raw !== null)
        try {
          const parsed = parseSus(raw);
          if (parsed.combo !== chartRow.fullComboNoteCount)
            throw new Error(
              `the chart has ${parsed.combo} combo, master ${chartRow.fullComboNoteCount}`,
            );
          chart = parsed;
        } catch (error) {
          problems.push(
            `chart ${song.id}_${difficulty} left out: ${error instanceof Error ? error.message : String(error)}`,
          );
          if (problems.length > MAX_UNREADABLE_CHARTS)
            throw new Error(
              `more than ${MAX_UNREADABLE_CHARTS} charts are unreadable: ${problems[0]}`,
              { cause: error },
            );
        }
      const chartCoefficient =
        chartRow.scoreCoefficientPermyriadMultiply / 10000;
      const coefficient = songCoefficient(
        song.liveScoreCoefficientPermil ?? 0,
        row.difficultyLevel,
      );
      let stats: MusicChartStats | null = null;
      let efficiency: MusicEfficiency | null = null;
      scoring[difficulty] = null;
      if (chart) {
        const found = chartStats(chart);
        const { counts } = chart;
        stats = {
          averageNps: found.averageNps,
          criticalNotes: found.criticalNotes,
          groups: {
            flick: counts.flick + counts.holdFlickEnd,
            hold:
              counts.holdStart +
              counts.holdEnd +
              counts.holdRelay +
              counts.holdTick,
            tap: counts.tap,
          },
          lastNote: found.lastNote,
          peakNps: found.peakNps,
          scrollChanges: found.scrollChanges,
        };
        // BPM changes are the song's; every difficulty has the same.
        bpm ??= found.bpm;
        const events = chartScoring(chart);
        scoring[difficulty] = events;
        const figures = scoreEfficiency(events, {
          chart: chartCoefficient,
          song: coefficient,
        });
        efficiency = {
          chartCoefficient,
          comboBonus: round(figures.comboBonus, 6),
          counts: classCounts(weightedCounts(events).counts),
          fever: events.fever && {
            counts: classCounts(weightedCounts(events, ...events.fever).counts),
            end: events.fever[1],
            start: events.fever[0],
          },
          feverShare:
            figures.feverShare === null ? null : round(figures.feverShare, 6),
          multiplier: round(figures.multiplier, 6),
          score: figures.score,
          skillShare: round(figures.skillShare, 6),
          skills: events.skills.flatMap((start) =>
            start === null
              ? []
              : [
                  {
                    counts: classCounts(
                      weightedCounts(events, start, start + LIST_SKILL_MS)
                        .counts,
                    ),
                    start,
                  },
                ],
          ),
          songCoefficient: round(coefficient, 6),
        };
        previews.set(`${song.id}_${difficulty}`, chartPreview(chart));
      }
      difficulties[difficulty] = {
        chartCoefficient,
        efficiency,
        level: row.difficultyLevel,
        notes: chartRow.fullComboNoteCount,
        stats,
      };
    }

    const mvRows = source.mvs
      .filter((mv) => mv.musicId === song.id)
      .sort((a, b) => a.order - b.order);
    const movie = (category: string) => {
      const mv = mvRows.find((row) => row.musicMvCategoryId === category);
      if (!mv?.mvAssetId) return null;
      return {
        thumbnail: resolve('music-mv-thumb', mv.thumbnailAssetId),
        video: resolve('music-mv', mv.mvAssetId),
      };
    };
    const slideRow = mvRows.find(
      (row) => row.slideMvAssetId && (row.slideMvAssetCount ?? 0) > 0,
    );
    const slides = slideRow
      ? Array.from({ length: slideRow.slideMvAssetCount ?? 0 }, (_, index) => {
          const id = `${slideRow.slideMvAssetId}_${String(index + 1).padStart(3, '0')}`;
          return {
            image: resolve('music-mv-slide', id),
            thumbnail: resolve('music-mv-slide', id, 'thumb-320'),
          };
        })
      : [];
    const media: MusicMedia = {
      live: movie('music_mv_category-live'),
      mv: movie('music_mv_category-mv'),
      slides,
    };

    const start = song.startTime === null ? null : Number(song.startTime);
    const quest = source.questTypes.get(song.id);
    const obtain: MusicObtain =
      song.releaseType === RELEASE_TYPE_SHOP
        ? 'shop'
        : song.releaseType === RELEASE_TYPE_REWARD && quest === 'character'
          ? 'memberQuest'
          : song.releaseType === RELEASE_TYPE_REWARD && quest === 'main'
            ? 'mainQuest'
            : 'free';
    const category = categories[song.categoryType];
    const singerType = singerTypes[song.musicSingerType];
    if (!category || !singerType)
      throw new Error(
        `${song.id}: unknown category ${song.categoryType} or singer type ${song.musicSingerType}`,
      );
    const titleJa = required(song.titleLangId).jpn;
    const item: MusicListItem = {
      audio:
        resolve('music-audio', `music_short_${song.assetId}`, 'aac') ??
        resolve('music-audio', `music_short_${song.assetId}`),
      atLaunch: start !== null && start <= LAUNCH_PLACEHOLDER,
      bpm,
      category,
      characterIds: JSON.parse(song.characterIds ?? '[]') as string[],
      chorus:
        song.chorusStartMillisecond !== null &&
        song.chorusEndMillisecond !== null &&
        song.chorusEndMillisecond > song.chorusStartMillisecond
          ? {
              end: song.chorusEndMillisecond,
              start: song.chorusStartMillisecond,
            }
          : null,
      copyright: song.copyright || null,
      credits: {
        arranger: text(song.arrangerLangId),
        composer: text(song.composerLangId),
        lyricist: text(song.lyricistLangId),
      },
      difficulties,
      id: song.id,
      images: {
        jacket: resolve('music-jacket', song.jacketAssetId),
        jacketThumbnail: resolve(
          'music-jacket',
          song.jacketAssetId,
          'thumb-640',
        ),
      },
      length: song.playingSeconds,
      mv: {
        live: media.live !== null,
        mv: media.mv !== null,
        slides: slides.length,
      },
      obtain,
      order: song.order,
      releasedAt: start === null ? null : new Date(start).toISOString(),
      singer: text(song.characterGroupDisplayNameLangId),
      singerType,
      streamingMute: source.muted.has(`music_short_${song.assetId}`),
      title: required(song.titleLangId),
      titleJa,
      titleRubyJa: required(song.titleRubyLangId).jpn,
      unlock:
        obtain === 'memberQuest' || obtain === 'mainQuest'
          ? text(song.lockDescriptionLangId)
          : null,
      youtubeUrl: song.mvUrl || null,
    };
    list.push(item);
    details.set(song.id, { media, music: item, scoring });
  }
  return { details, list: { music: list }, previews, problems };
}

/** The songs a list added and removed against the version before it, by id. */
export function musicChanges(
  list: SongIds,
  previous: SongIds,
): { added: string[]; removed: string[] } {
  const missingFrom = (source: SongIds, other: SongIds) => {
    const ids = new Set(other.music.map((song) => song.id));
    return source.music.map((song) => song.id).filter((id) => !ids.has(id));
  };
  return {
    added: missingFrom(list, previous),
    removed: missingFrom(previous, list),
  };
}
