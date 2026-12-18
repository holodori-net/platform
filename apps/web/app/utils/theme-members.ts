/** A member the settings panel offers a theme for. */
export interface ThemeMember {
  aliases: readonly string[];
  /** The member's color as hex digits, when the game gives one. */
  color: null | string;
  /** The first group the member belongs to, by group order. */
  group: null | { id: string; name: string };
  icon: null | string;
  id: string;
  name: string;
  shortName: string;
}

export interface ThemeGroup {
  id: string;
  name: string;
}

interface Roster {
  groups: readonly {
    characterIds: readonly string[];
    id: string;
    name: string;
    order: number;
  }[];
  members: readonly {
    aliases?: readonly string[];
    color1: null | string;
    id: string;
    images?: { icon?: null | string };
    isPlayable?: boolean;
    name: string;
    order: number;
    shortName?: string;
  }[];
  themes: readonly { id: string }[];
}

/**
 * The playable members that have a theme, in roster order, each with its first group,
 * and the groups that hold at least one of them.
 * @param roster - `GET /members`.
 * @returns The members and groups the settings panel lists.
 */
export function themeMembers(roster: Roster): {
  groups: ThemeGroup[];
  members: ThemeMember[];
} {
  const themed = new Set(roster.themes.map((theme) => theme.id));
  const groups = [...roster.groups].sort((a, b) => a.order - b.order);
  const members = [...roster.members]
    .filter((member) => themed.has(member.id) && member.isPlayable !== false)
    .sort((a, b) => a.order - b.order)
    .map((member) => {
      const group = groups.find((entry) =>
        entry.characterIds.includes(member.id),
      );
      return {
        aliases: member.aliases ?? [],
        color: member.color1,
        group: group ? { id: group.id, name: group.name } : null,
        icon: member.images?.icon ?? null,
        id: member.id,
        name: member.name,
        shortName: member.shortName ?? '',
      };
    });
  return {
    groups: groups
      .filter((group) =>
        members.some((member) => group.characterIds.includes(member.id)),
      )
      .map(({ id, name }) => ({ id, name })),
    members,
  };
}

/**
 * Whether a member matches what was typed: any of its names holds the text,
 * whatever the case.
 * @param member - The member.
 * @param text - The search text.
 * @returns True for an empty search too.
 */
export function memberMatches(member: ThemeMember, text: string): boolean {
  const needle = text.trim().toLowerCase();
  if (!needle) return true;
  return [member.name, member.shortName, ...member.aliases].some((name) =>
    name.toLowerCase().includes(needle),
  );
}
