import type { MemberGroup } from '../model/member-select.ts';
import type { GameDatabase } from './database.ts';

import { transformCharacterGroups } from './converters/character-groups.ts';

export function readMemberGroups(database: GameDatabase): MemberGroup[] {
  const groups = transformCharacterGroups(database)
    .filter((group) => group.isRegular)
    .map(({ id, name, characterIds, order }) => ({
      id,
      name,
      characterIds,
      order,
    }));
  return groups;
}
