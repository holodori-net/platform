import {
  createSearch,
  type SearchHit,
  type SearchIndexPayload,
} from '@holodori/game-data/search';

import type { CardItem, MembersResponse } from '~/utils/api-types';
import type { MusicItem } from '~/utils/music';

import {
  rankSongs,
  resolveHits,
  type SearchMember,
  searchMembers,
} from '~/utils/site-search';

/** A member as a song's card draws it. */
export interface SearchSinger {
  color?: string;
  icon: null | string;
  name: string;
}

interface Loaded {
  cards: Map<string, CardItem>;
  members: Map<string, SearchMember>;
  search: (query: string) => SearchHit[];
  /** Every member by id, playable or not, for the songs' singers. */
  singers: Map<string, SearchSinger>;
  songs: Map<string, MusicItem>;
}

export interface SiteSearchResults {
  cards: CardItem[];
  members: SearchMember[];
  singers: ReadonlyMap<string, SearchSinger>;
  songs: MusicItem[];
}

// What the search needs, per game locale: the index, and the member, card
// and song lists the results are drawn from. It is downloaded once, on the
// first use of the search, and only in the browser; searching then asks no
// server.
const loaded = new Map<string, Promise<Loaded>>();
let index: Promise<(query: string) => SearchHit[]> | undefined;

/** The search over members, cards and songs, which runs in the browser. */
export function useSiteSearch() {
  const { game } = useSite();
  const baseURL = apiBase();

  /** Downloads the index and the lists the results are shown from. */
  function load(): Promise<Loaded> {
    const key = game.value;
    const known = loaded.get(key);
    if (known) return known;
    index ??= $fetch<SearchIndexPayload>('/search-index', { baseURL }).then(
      (payload) => createSearch(payload.documents),
    );
    index.catch(() => {
      index = undefined;
    });
    const request = Promise.all([
      index,
      $fetch<MembersResponse>('/members', { baseURL, query: { game: key } }),
      $fetch<{ cards: CardItem[] }>('/cards', {
        baseURL,
        query: { fields: 'cards', game: key },
      }),
      $fetch<{ music: MusicItem[] }>('/music', {
        baseURL,
        query: { game: key },
      }),
    ]).then(([search, roster, list, music]) => ({
      cards: new Map(list.cards.map((card) => [card.id, card])),
      members: searchMembers(roster),
      search,
      singers: new Map(
        roster.members.map((member) => [
          member.id,
          {
            color: member.color1 ? `#${member.color1}` : undefined,
            icon: member.images?.icon ?? null,
            name: member.name,
          },
        ]),
      ),
      songs: new Map(music.music.map((song) => [song.id, song])),
    }));
    request.catch(() => {
      loaded.delete(key);
    });
    loaded.set(key, request);
    return request;
  }

  /** The members, cards and open songs a text finds, best first. */
  async function find(query: string): Promise<SiteSearchResults> {
    const data = await load();
    const hits = data.search(query);
    return {
      ...resolveHits(hits, query, data.members, data.cards),
      singers: data.singers,
      songs: rankSongs(hits, data.songs, Date.now()),
    };
  }

  return { find, load };
}
