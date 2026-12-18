import MiniSearch, { type Options } from 'minisearch';

import type { CardListPayload } from './model/cards/list-data.ts';
import type { CharacterListItemData } from './model/characters.ts';
import type { MemberGroup } from './model/member-select.ts';
import type { MusicListItem } from './model/music.ts';

import { gameLocales } from './language.ts';

export type SearchKind = 'card' | 'member' | 'song';

/** The fields of a document that a search looks in. */
export const searchFields = [
  'name',
  'member',
  'costume',
  'group',
  'credit',
] as const;
export type SearchField = (typeof searchFields)[number];

/**
 * One searchable item. Every field holds its names in every game locale; a
 * member's names include its aliases. A song's name is its title (with the
 * Japanese reading), its member the singers, its group the singer credit and
 * its credit the lyricist, composer and arranger.
 */
export interface SearchDocument {
  costume: string;
  credit: string;
  group: string;
  /** `{kind}:{ref}`. */
  id: string;
  kind: SearchKind;
  member: string;
  name: string;
  /** The id of the card, member or song. */
  ref: string;
}

export interface SearchHit {
  /** The fields any term was found in. */
  fields: SearchField[];
  id: string;
  kind: SearchKind;
  score: number;
}

/** `data/{mv}/search.json`, as `GET /search-index` returns it. */
export interface SearchIndexPayload {
  documents: SearchDocument[];
}

/** Scripts written without spaces, which are indexed by character pairs. */
const unspaced =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}ー]+|[^\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}ー]+/gu;
const isUnspaced =
  /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}ー]/u;

function words(text: string): string[] {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .flatMap((word) => word.match(unspaced) ?? []);
}

function pairs(run: string): string[] {
  const characters = [...run];
  return characters.slice(1).map((second, i) => `${characters[i]}${second}`);
}

/** The terms of one run: itself, or its characters and pairs. */
const runTerms = (run: string) =>
  isUnspaced.test(run) ? [...run, ...pairs(run)] : [run];

/**
 * The text's words with the punctuation inside them dropped ("Q.E.D." is
 * "qed", "Muteki☆Honki" is "mutekihonki"), and each line as one word with
 * no spaces at all, so a name typed without its spaces or marks is found.
 */
function compactWords(text: string): string[] {
  const plain = text.normalize('NFKC').toLowerCase();
  const strip = (part: string) => part.replace(/[^\p{L}\p{N}]+/gu, '');
  return [
    ...plain.split(/\s+/u).map(strip),
    ...plain.split('\n').map(strip),
  ].flatMap((word) => word.match(unspaced) ?? []);
}

/**
 * Index terms: words as they are, and for Japanese, Chinese and Korean runs
 * every character and every pair of neighbours, so any part of a name of two
 * or more characters matches. Then the terms of the compact words that the
 * words lack.
 */
function tokenize(text: string): string[] {
  const terms = words(text).flatMap(runTerms);
  const known = new Set(terms);
  const extra = new Set(
    compactWords(text)
      .flatMap(runTerms)
      .filter((term) => !known.has(term)),
  );
  return [...terms, ...extra];
}

/** Query terms: a run of several characters must match by its pairs. */
function tokenizeQuery(text: string): string[] {
  return words(text).flatMap((run) => {
    if (!isUnspaced.test(run)) return [run];
    const found = pairs(run);
    return found.length ? found : [run];
  });
}

const options: Options<SearchDocument> = {
  fields: [...searchFields],
  // The tokenizer already normalizes; pairs and characters are kept as terms.
  processTerm: (term) => term,
  searchOptions: {
    boost: { credit: 0.5, name: 3 },
    combineWith: 'AND',
    // Only words in spaced scripts complete as typed; pairs match exactly.
    prefix: (term) => !isUnspaced.test(term),
    tokenize: tokenizeQuery,
  },
  storeFields: ['kind', 'ref'],
  tokenize,
};

const everyLocale = (text: Record<string, string> | undefined) =>
  text
    ? [...new Set(gameLocales.map((locale) => text[locale]))].join('\n')
    : '';

/** The texts' lines, each once. */
const lines = (texts: string[]) =>
  [...new Set(texts.flatMap((text) => text.split('\n')).filter(Boolean))].join(
    '\n',
  );

/**
 * The search documents of one data version: its members, then its cards,
 * then its songs. Songs not open yet are in it too, so they are found once
 * they open; the reader leaves them out until then, as the music list does.
 */
export function buildSearchDocuments(source: {
  cards: Pick<CardListPayload, 'cards' | 'costumes'>;
  groups: readonly MemberGroup[];
  members: readonly CharacterListItemData[];
  music?: readonly Pick<
    MusicListItem,
    | 'characterIds'
    | 'credits'
    | 'id'
    | 'singer'
    | 'title'
    | 'titleJa'
    | 'titleRubyJa'
  >[];
}): SearchDocument[] {
  const groupsOf = (characterId: string) =>
    source.groups
      .filter((group) => group.characterIds.includes(characterId))
      .map((group) => everyLocale(group.name))
      .join('\n');
  const aliasesOf = new Map(
    source.members.map((member) => [member.id, member.aliases]),
  );
  const namesOf = (characterId: string) => {
    const member = source.members.find((item) => item.id === characterId);
    return member
      ? [everyLocale(member.name), ...member.aliases].join('\n')
      : '';
  };
  return [
    ...source.members.map((member): SearchDocument => ({
      costume: '',
      credit: '',
      group: groupsOf(member.id),
      id: `member:${member.id}`,
      kind: 'member',
      member: '',
      name: [everyLocale(member.name), ...member.aliases].join('\n'),
      ref: member.id,
    })),
    ...source.cards.cards.map((card): SearchDocument => ({
      costume: everyLocale(source.cards.costumes[card.costumeId ?? '']?.name),
      credit: '',
      group: '',
      id: `card:${card.id}`,
      kind: 'card',
      member: [
        everyLocale(card.characterName),
        ...(aliasesOf.get(card.characterId) ?? []),
      ].join('\n'),
      name: everyLocale(card.name),
      ref: card.id,
    })),
    ...(source.music ?? []).map((song): SearchDocument => ({
      costume: '',
      credit: lines(
        [song.credits.lyricist, song.credits.composer, song.credits.arranger]
          .filter((credit) => credit !== null)
          .map(everyLocale),
      ),
      group: everyLocale(song.singer ?? undefined),
      id: `song:${song.id}`,
      kind: 'song',
      member: lines(song.characterIds.map(namesOf)),
      name: lines([everyLocale(song.title), song.titleJa, song.titleRubyJa]),
      ref: song.id,
    })),
  ];
}

/**
 * Indexes the documents of `GET /search-index` and returns the search
 * function. The index is built where it is used: for a few hundred names that
 * takes milliseconds, and the documents are a fifth of a serialized index.
 */
export function createSearch(
  documents: readonly SearchDocument[],
): (query: string) => SearchHit[] {
  const index = new MiniSearch<SearchDocument>(options);
  index.addAll(documents);
  return (query) =>
    index.search(query).map((result) => ({
      fields: [...new Set(Object.values(result.match).flat())].filter(
        (field): field is SearchField =>
          (searchFields as readonly string[]).includes(field),
      ),
      id: result.ref as string,
      kind: result.kind as SearchKind,
      score: result.score,
    }));
}
