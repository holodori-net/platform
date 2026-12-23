import type { LocalizedText } from './localized-text.ts';
import type { VoiceLine } from './voices.ts';

// The files of a playable member's page: who they are (`profile`), what they
// say and their music (`voices`) and their pictures (`pictures`). Each is
// read by the part of the page that shows it. Paths are under the assets
// domain; a picture the asset revision lacks is left out.

export interface MemberProfilePayload {
  birthday: { day: number; month: number };
  /** How many cards they have, removed ones included. */
  cards: number;
  /** Their one-line greeting. */
  comment: LocalizedText | null;
  debut: { day: number; month: number; year: number };
  description: LocalizedText | null;
  /** What their fans are called. */
  fanName: LocalizedText | null;
  links: { x: null | string; youtube: null | string };
  /** The songs they sing; the reader counts those that are open. */
  songs: { atLaunch: boolean; id: string; releasedAt: null | string }[];
}

/** The game's voice list groups the lines by these, in this order. */
export const memberVoiceCategories = [
  'system',
  'member',
  'live',
  'other',
] as const;

export interface MemberVoiceLine extends VoiceLine {
  category: (typeof memberVoiceCategories)[number];
}

/** One of the two lines of an exchange. */
export interface ExchangeLine {
  audio: null | string;
  characterId: string;
  text: LocalizedText;
  textJa: string;
}

/** What two members say to each other when a live starts. */
export interface MemberExchange {
  /** The card that brings it; null for those every pair has. */
  card: { id: string; name: LocalizedText } | null;
  id: string;
  lines: ExchangeLine[];
}

export interface MemberExchangePartner {
  exchanges: MemberExchange[];
  icon: null | string;
  id: string;
  name: LocalizedText;
}

export interface MemberVoicesPayload {
  /** The exchanges with each partner, in the order of the member list. */
  exchanges: MemberExchangePartner[];
  /** The music of their profile in the game, as AAC, which can be seeked. */
  music: null | string;
  voices: MemberVoiceLine[];
}

/** A picture in full, and a small copy where one is stored. */
export interface Picture {
  image: string;
  thumbnail: null | string;
}

/** A picture with words in it, drawn once per game language. */
export interface LocalizedPicture {
  image: LocalizedText;
  thumbnail: LocalizedText | null;
}

export const memberTitleGroups = [
  'unlock',
  'rank',
  'join',
  'medal',
  'rating',
  'score',
] as const;

/**
 * How a title is earned: unlocking the member, their rank reaching `value`,
 * joining the membership, trading its medals, being among the first `value`
 * of the member's rating, and their rating reaching `value`.
 */
export type MemberTitleGroup = (typeof memberTitleGroups)[number];

export const memberTitleSizes = ['small', 'medium', 'large'] as const;

export interface MemberTitle extends LocalizedPicture {
  group: MemberTitleGroup;
  id: string;
  name: LocalizedText;
  size: (typeof memberTitleSizes)[number];
  value: null | number;
}

/** The expressions of the stories, in the order the page shows them. */
export const memberExpressions = [
  'idle',
  'smile',
  'joy',
  'doya',
  'anger',
  'sad',
  'surprise',
] as const;

export const liveSkinWords = [
  'perfect',
  'great',
  'good',
  'bad',
  'miss',
  'auto',
] as const;

export const memberIconKinds = [
  'icon',
  'parkIcon',
  'motif',
  'motifAlternate',
  'keyChain',
  'keyBand',
  'medal',
  'phone',
] as const;

export interface MemberPicturesPayload {
  art: null | Picture;
  /** Newest first; few members have had one in the game so far. */
  birthdays: {
    banner: LocalizedPicture | null;
    /** `YYYY-MM-DD`. */
    date: string;
    login: LocalizedPicture | null;
    title: (LocalizedPicture & { id: string; name: LocalizedText }) | null;
  }[];
  faces: (Picture & {
    expression: (typeof memberExpressions)[number];
    number: number;
  })[];
  /**
   * What they hold or wear in the park. The headwear every member has comes
   * as the package (`image`) and the item to draw on it (`item`).
   */
  goods: (Picture & {
    id: string;
    item: null | Picture;
    name: LocalizedText;
  })[];
  icons: (Picture & { kind: (typeof memberIconKinds)[number] })[];
  /** How a live looks with the member's skin. */
  liveSkin: {
    combo: null | Picture;
    preview: null | Picture;
    /** White on black, to be blended with the page. */
    tap: null | Picture;
    words: (Picture & { word: (typeof liveSkinWords)[number] })[];
  };
  outfits: {
    /** Worn in lives; each comes with a card. */
    live: (Picture & {
      card: { id: string; name: LocalizedText } | null;
      id: string;
      name: LocalizedText;
    })[];
    park: (Picture & { id: string; name: LocalizedText })[];
  };
  room: null | Picture;
  stickers: {
    /** Given on joining the membership, usable while it lasts. */
    join: (LocalizedPicture & { id: string; name: LocalizedText })[];
    /** What the membership's medal is called. */
    medal: LocalizedText | null;
    /** Traded for medals and kept afterwards. */
    trade: (LocalizedPicture & { id: string; name: LocalizedText })[];
  };
  titles: MemberTitle[];
}
