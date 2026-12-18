import type { GameLocale } from '@holodori/game-data/language';
import type { CardListItemData } from '@holodori/game-data/model/cards/list-data';
import type { CharacterListItemData } from '@holodori/game-data/model/characters';
import type { MemberGroup } from '@holodori/game-data/model/member-select';
import type { MemberTheme } from '@holodori/game-data/theme';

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

export interface MembersResponse extends Versioned {
  groups: Projected<MemberGroup>[];
  members: Projected<CharacterListItemData>[];
  themes: Projected<MemberTheme>[];
}
