import type { CardListItemData } from './cards/list-data.ts';
import type { CharacterData } from './characters.ts';
import type { MusicListItem } from './music.ts';

import {
  type AssetResolver,
  type MemberImages,
  memberImages,
  noAssets,
} from './assets.ts';

export type HomeBirthday = Pick<
  CharacterData,
  'assetId' | 'color1' | 'id' | 'name'
> & { day: number; images: Pick<MemberImages, 'icon'>; month: number };

export interface HomePayload {
  /**
   * Every member's birthday in calendar order. Which ones are upcoming
   * depends on the day the page is read, so the reader picks them
   * (`upcomingBirthdays`) and the payload stays the same for a data version.
   */
  birthdays: HomeBirthday[];
  newCards: {
    /** When the batch was added, or null while no card has a known date. */
    addedAt: string | null;
    cards: CardListItemData[];
  };
  /**
   * The songs the home page may show as new, newest release first: those
   * opened within `NEW_SONG_DAYS` days when the data was built, those not open
   * yet, and the latest day's songs. Which are new depends on the time the
   * page is read, so the reader picks them (`homeNewSongs`).
   */
  newSongs: MusicListItem[];
  /** The home sections that have data, in display order. */
  sections: ('birthdays' | 'newCards' | 'newSongs')[];
}

/** Songs opened within this many days are new (P2Home 7, the NEW mark). */
export const NEW_SONG_DAYS = 7;

const DAY = 86_400_000;
/** The game's days turn in Japan. */
const JST = 9 * 3_600_000;
const gameDay = (time: number) => Math.floor((time + JST) / DAY);

type DatedSong = Pick<MusicListItem, 'atLaunch' | 'order' | 'releasedAt'>;

/** A song's release time; null for songs from launch or without a date. */
const releaseTime = (song: DatedSong) =>
  song.atLaunch || !song.releasedAt ? null : Date.parse(song.releasedAt);

/** Newest release first, then by game order (last first), as the music list. */
const newestFirst = <T extends DatedSong>(songs: readonly T[]) =>
  [...songs].sort(
    (a, b) =>
      (releaseTime(b) ?? 0) - (releaseTime(a) ?? 0) || b.order - a.order,
  );

/**
 * The new songs as of `now` (P2Home 7): those opened within `NEW_SONG_DAYS`
 * days, the ones with the NEW mark, newest first. When none opened that
 * recently, the songs of the latest day any opened, with when the newest of
 * them opened (`openedAt`), so the row is never empty while any song has a
 * date. Songs from launch never count.
 */
export function homeNewSongs<T extends DatedSong>(
  songs: readonly T[],
  now: number,
): { openedAt: null | string; songs: T[] } {
  const open = newestFirst(songs).filter((song) => {
    const time = releaseTime(song);
    return time !== null && time <= now;
  });
  const recent = open.filter(
    (song) => now - (releaseTime(song) ?? 0) < NEW_SONG_DAYS * DAY,
  );
  if (recent.length) return { openedAt: null, songs: recent };
  const [latest] = open;
  if (!latest) return { openedAt: null, songs: [] };
  const day = gameDay(releaseTime(latest) ?? 0);
  return {
    openedAt: latest.releasedAt,
    songs: open.filter((song) => gameDay(releaseTime(song) ?? 0) === day),
  };
}

/**
 * The songs `homeNewSongs` can pick at `now` or any time after it, newest
 * first: those not open yet, those opened within `NEW_SONG_DAYS` days, and
 * the songs of the latest day any opened.
 */
export function newSongCandidates<T extends DatedSong>(
  songs: readonly T[],
  now: number,
): T[] {
  const latest = homeNewSongs(songs, now).songs[0];
  const latestDay = latest ? gameDay(releaseTime(latest) ?? 0) : null;
  return newestFirst(songs).filter((song) => {
    const time = releaseTime(song);
    return (
      time !== null &&
      (now - time < NEW_SONG_DAYS * DAY || gameDay(time) === latestDay)
    );
  });
}

/** Cards shown as new while no card has a known `addedAt`. */
const FALLBACK_NEW_CARDS = 8;

/**
 * The newest batch of cards: those sharing the latest `addedAt`, by rarity
 * descending then id. While no card has a date (master carries none; they come
 * from comparing data versions),
 * the cards with the highest `order`, which the game assigns in release order.
 */
export function newestCards(
  cards: readonly CardListItemData[],
): HomePayload['newCards'] {
  const live = cards.filter((card) => card.removedAt === null);
  const addedAt = live.reduce<string | null>(
    (latest, card) =>
      card.addedAt !== null && (latest === null || card.addedAt > latest)
        ? card.addedAt
        : latest,
    null,
  );
  if (addedAt === null)
    return {
      addedAt,
      cards: [...live]
        .sort((a, b) => b.order - a.order || a.id.localeCompare(b.id))
        .slice(0, FALLBACK_NEW_CARDS),
    };
  return {
    addedAt,
    cards: live
      .filter((card) => card.addedAt === addedAt)
      .sort((a, b) => b.rarity - a.rarity || a.id.localeCompare(b.id)),
  };
}

export function buildHome(
  cards: readonly CardListItemData[],
  characters: readonly Pick<
    CharacterData,
    'assetId' | 'birthday' | 'color1' | 'id' | 'name' | 'order'
  >[],
  resolve: AssetResolver = noAssets,
  music: { now: number; songs: readonly MusicListItem[] } = {
    now: 0,
    songs: [],
  },
): HomePayload {
  const birthdays = [...characters]
    .sort(
      (a, b) =>
        a.birthday.month - b.birthday.month ||
        a.birthday.day - b.birthday.day ||
        a.order - b.order ||
        a.id.localeCompare(b.id),
    )
    .map(({ assetId, birthday, color1, id, name }) => ({
      assetId,
      color1,
      day: birthday.day,
      id,
      images: { icon: memberImages(resolve, assetId).icon },
      month: birthday.month,
      name,
    }));
  const newCards = newestCards(cards);
  const newSongs = newSongCandidates(music.songs, music.now);
  const sections: HomePayload['sections'] = [];
  if (newCards.cards.length) sections.push('newCards');
  if (newSongs.length) sections.push('newSongs');
  if (birthdays.length) sections.push('birthdays');
  return { birthdays, newCards, newSongs, sections };
}

/**
 * The birthdays within `days` days from `today` (a calendar date: the
 * visitor's today), soonest first, each with the days left (0 is today).
 * 29 February counts as the 28th in years without one.
 * Works on any list in calendar order, projected to one locale or not.
 */
export function upcomingBirthdays<T extends { day: number; month: number }>(
  birthdays: readonly T[],
  today: { day: number; month: number; year: number },
  days = 30,
): (T & { daysLeft: number })[] {
  const start = Date.UTC(today.year, today.month - 1, today.day);
  const dayMs = 86_400_000;
  const result: (T & { daysLeft: number })[] = [];
  for (const birthday of birthdays) {
    for (const year of [today.year, today.year + 1]) {
      // 29 February exists only in leap years; other years keep it on the
      // 28th.
      const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
      const day =
        birthday.month === 2 && birthday.day === 29 && !leap
          ? 28
          : birthday.day;
      const date = new Date(Date.UTC(year, birthday.month - 1, day));
      const daysLeft = Math.round((date.getTime() - start) / dayMs);
      if (daysLeft < 0) continue;
      if (daysLeft <= days) result.push({ ...birthday, daysLeft });
      break;
    }
  }
  return result.sort((a, b) => a.daysLeft - b.daysLeft);
}
