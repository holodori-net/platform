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
   * The newest songs, newest release first: the ten newest released when the
   * data was built, after any not open yet. Which are open depends on the
   * time the page is read, so the reader picks them.
   */
  newSongs: MusicListItem[];
  /** The home sections that have data, in display order. */
  sections: ('birthdays' | 'newCards' | 'newSongs')[];
}

/** Songs the home page shows (P2Home 7). */
export const NEW_SONGS = 10;

/** A song's release time; songs from launch count as the oldest. */
const releaseTime = (song: Pick<MusicListItem, 'atLaunch' | 'releasedAt'>) =>
  song.atLaunch || !song.releasedAt ? 0 : Date.parse(song.releasedAt);

/**
 * The newest songs as of `now`, newest release first, then by game order
 * (last first), as the music list sorts by default: those not open yet
 * (they open later without a new build), then the `shown` newest open.
 */
export function newestSongs<
  T extends Pick<MusicListItem, 'atLaunch' | 'order' | 'releasedAt'>,
>(songs: readonly T[], now: number, shown = NEW_SONGS): T[] {
  const sorted = [...songs].sort(
    (a, b) => releaseTime(b) - releaseTime(a) || b.order - a.order,
  );
  const upcoming = sorted.filter((song) => releaseTime(song) > now);
  const open = sorted.filter((song) => releaseTime(song) <= now);
  return [...upcoming, ...open.slice(0, shown)];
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
  const newSongs = newestSongs(music.songs, music.now);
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
