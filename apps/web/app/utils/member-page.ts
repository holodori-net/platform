import type { MemberProfilePayload } from '@holodori/game-data/model/member-pages';

import type { Projected } from './api-types.ts';

/** What the member page hands to the page under each of its tabs. */
export interface MemberPageProps {
  /** The member's official colours; null without any. */
  colors: null | string[];
  /** Null while the page still loads who the member is. */
  member: null | { icon: null | string; id: string; name: string };
  memberId: string;
  /** Null until it is loaded, or without one. */
  profile: null | Projected<MemberProfilePayload>;
  /** Every member by id, for the other singers of their songs. */
  singers: Record<
    string,
    { color: null | string; iconPath: null | string; name: string }
  >;
}

/**
 * Reads one part of a member's page. Null when the live data has none: it
 * was built before these pages, or the member has nothing to show there.
 */
export async function readMemberPart<T>(
  id: string,
  part: 'pictures' | 'profile' | 'voices',
  options: { baseURL: string; query: { game: string } },
): Promise<null | T> {
  try {
    return await $fetch<T>(`/members/${encodeURIComponent(id)}/${part}`, {
      ...options,
      retry: 1,
    });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 404) return null;
    throw error;
  }
}
