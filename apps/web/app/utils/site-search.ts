import { joinNames, type SiteLocale } from './locales.ts';

/** A member as the search shows it. */
export interface SearchMember {
  /** The member's color as hex digits, when the game gives one. */
  color: null | string;
  /** The first group the member belongs to, by group order. */
  group: null | string;
  icon: null | string;
  id: string;
  name: string;
}

interface Roster {
  groups: readonly {
    characterIds: readonly string[];
    name: string;
    order: number;
  }[];
  members: readonly {
    color1: null | string;
    id: string;
    images?: { icon?: null | string };
    isPlayable?: boolean;
    name: string;
  }[];
}

/**
 * The members of `GET /members` by id, as the search shows them.
 * @param roster - `GET /members` in the game locale to show.
 * @returns The playable members, keyed by id. The others have no page, so
 * the search leaves them out.
 */
export function searchMembers(roster: Roster): Map<string, SearchMember> {
  const groups = [...roster.groups].sort((a, b) => a.order - b.order);
  return new Map(
    roster.members
      .filter((member) => member.isPlayable !== false)
      .map((member) => [
        member.id,
        {
          color: member.color1,
          group:
            groups.find((group) => group.characterIds.includes(member.id))
              ?.name ?? null,
          icon: member.images?.icon ?? null,
          id: member.id,
          name: member.name,
        },
      ]),
  );
}

const plain = (text: string) => text.normalize('NFKC').trim().toLowerCase();

/** What a song's ranking reads (P2Search 1). */
export interface SearchSong {
  atLaunch: boolean;
  order: number;
  releasedAt: null | string;
  singerType: string;
}

/** A song's release time; songs from launch count as the oldest. */
const releaseTime = (song: SearchSong) =>
  song.atLaunch || !song.releasedAt ? 0 : Date.parse(song.releasedAt);

/**
 * How well a song matched: by its title first, then by a singer's name or
 * the singer credit (solo songs before group songs), then by anything else
 * (its writers).
 */
function songTier(song: SearchSong, fields: readonly string[]): number {
  if (fields.includes('name')) return 0;
  if (fields.includes('member') || fields.includes('group'))
    return song.singerType === 'solo' ? 1 : 2;
  return 3;
}

/**
 * Songs found, best first (P2Search 1): by how they matched, then the
 * newest release, then the game order (last first), as the music list
 * breaks ties. Songs not open at `now` are left out, as on the list.
 */
export function rankSongs<Song extends SearchSong>(
  hits: readonly { fields?: readonly string[]; id: string; kind: string }[],
  songs: ReadonlyMap<string, Song>,
  now: number,
): Song[] {
  const found: { song: Song; tier: number }[] = [];
  for (const hit of hits) {
    if (hit.kind !== 'song') continue;
    const song = songs.get(hit.id);
    if (!song || releaseTime(song) > now) continue;
    found.push({ song, tier: songTier(song, hit.fields ?? []) });
  }
  return found
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        releaseTime(b.song) - releaseTime(a.song) ||
        b.song.order - a.song.order,
    )
    .map(({ song }) => song);
}

/**
 * Turns search hits into what the page shows, by relevance; a card whose name
 * is exactly what was typed comes first. Hits the lists do not hold (a member
 * or card of another data version) are left out.
 * @param hits - The hits, best first.
 * @param query - What was typed.
 * @param members - The members by id.
 * @param cards - The cards by id.
 * @returns The members and the cards found.
 */
export function resolveHits<Card extends { name: string }>(
  hits: readonly { id: string; kind: string }[],
  query: string,
  members: ReadonlyMap<string, SearchMember>,
  cards: ReadonlyMap<string, Card>,
): { cards: Card[]; members: SearchMember[] } {
  const typed = plain(query);
  const foundMembers: SearchMember[] = [];
  const exact: Card[] = [];
  const rest: Card[] = [];
  for (const hit of hits) {
    if (hit.kind === 'member') {
      const member = members.get(hit.id);
      if (member) foundMembers.push(member);
    } else if (hit.kind === 'card') {
      const card = cards.get(hit.id);
      if (card) (plain(card.name) === typed ? exact : rest).push(card);
    }
  }
  return { cards: [...exact, ...rest], members: foundMembers };
}

/**
 * Who sings a song, as the music card writes it: up to three singers by
 * name; more, or none (the whole roster), by the song's singer credit.
 */
export function singerLine(
  song: { characterIds: readonly string[]; singer: null | string },
  members: ReadonlyMap<string, { name: string }>,
  site: SiteLocale,
): string {
  const names = song.characterIds.flatMap((id) => {
    const member = members.get(id);
    return member ? [member.name] : [];
  });
  const named =
    names.length > 0 &&
    names.length <= 3 &&
    names.length === song.characterIds.length;
  const line = joinNames(site, names);
  return named ? line : (song.singer ?? line);
}
