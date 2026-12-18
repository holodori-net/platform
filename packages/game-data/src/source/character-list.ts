import type { CharacterListItemData } from '../model/characters.ts';
import type { GameDatabase } from './database.ts';

import { type AssetResolver, memberImages, noAssets } from '../model/assets.ts';
import { transformCharacters } from './converters/characters.ts';

export function readCharacterList(
  database: GameDatabase,
  resolve: AssetResolver = noAssets,
): CharacterListItemData[] {
  const characters = transformCharacters(database);
  const characterList = characters.map(
    ({
      aliases,
      assetId,
      color1,
      id,
      isPlayable,
      name,
      order,
      productionId,
      shortName,
    }) => ({
      id,
      name,
      shortName,
      aliases,
      productionId,
      assetId,
      images: memberImages(resolve, assetId),
      isPlayable,
      order,
      color1,
    }),
  );
  return characterList;
}
