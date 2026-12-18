import type { CardListItemData } from '@holodori/game-data/model/cards/list-data';
import type { CharacterListItemData } from '@holodori/game-data/model/characters';
import type { MemberGroup } from '@holodori/game-data/model/member-select';
import type { MemberTheme } from '@holodori/game-data/theme';

import type { GameLocale } from './locales';

/** A payload as the API returns it for one game locale: every localized text is a string. */
export type Projected<T> =
  T extends Record<GameLocale, string>
    ? string
    : T extends readonly (infer Item)[]
      ? Projected<Item>[]
      : T extends object
        ? { [K in keyof T]: Projected<T[K]> }
        : T;

interface Versioned {
  assetRevision: null | string;
  masterVersion: string;
}

export type CardItem = Projected<CardListItemData>;

export interface CardsResponse extends Versioned {
  cards: CardItem[];
  searchTextByCardId: Record<string, string>;
}

export interface MembersResponse extends Versioned {
  groups: Projected<MemberGroup>[];
  members: Projected<CharacterListItemData>[];
  themes: Projected<MemberTheme>[];
}

export interface SkillLevelText {
  level: number;
  text: string;
}

/** The composed skill texts of one card (`skillTexts`). */
export interface CardSkillText {
  active: SkillLevelText[];
  leader: null | string;
  passive: SkillLevelText[];
  special: SkillLevelText[];
}

/** `GET /cards?fields=skillText,connect,costumes`: what card tiles show. */
export interface CardSectionsResponse extends Versioned {
  cards: CardItem[];
  connectEffects: Record<
    string,
    { description: string; extentGroupId: string; level: number }[]
  >;
  connectExtents: Record<string, { x: number; y: number }[]>;
  costumes: Record<string, { leaderSkillId: null | string; name: string }>;
  skillTexts: Record<string, CardSkillText>;
}

/** The skill sections of one card tile. */
export interface CardTileSkills {
  connect: null | {
    levels: SkillLevelText[];
    positions: { x: number; y: number }[];
  };
  costumeName: null | string;
  text: CardSkillText | undefined;
}
