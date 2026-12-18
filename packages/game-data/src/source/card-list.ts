import { log } from '@holodori/core';

import type {
  CardListItemData,
  CardListPayload,
  CardListSkillData,
} from '../model/cards/list-data.ts';
import type { GameDatabase } from './database.ts';

import { gameLocales } from '../language.ts';
import { cardImages, noAssets } from '../model/assets.ts';
import { buildCardSearchTextById } from '../model/cards/list-search.ts';
import { buildCardSkillTexts } from '../model/cards/skill-texts.ts';
import { composeCostumeSkillDescription } from '../model/live-skill-description.ts';
import {
  costumeIdsForCards,
  projectCardListSkills,
} from './card-list-skills.ts';
import { calculateCardListStats } from './card-list-stats.ts';
import { transformCardGrowth } from './converters/card-growth.ts';
import { transformCardSkillData } from './converters/card-skills.ts';
import { transformCards } from './converters/cards.ts';
import { transformCharacters } from './converters/characters.ts';
import { transformLiveSkillData } from './converters/live-skills.ts';
import { transformSkillTreeConnectEffects } from './converters/skill-tree-connect-effects.ts';

export function readCardList(gameDatabase: GameDatabase): CardListPayload {
  const cards = transformCards(gameDatabase);
  if (cards.length === 0) {
    return {
      cards: [],
      costumes: {},
      skills: emptySkills(),
      connectEffects: {},
      connectExtents: {},
      searchTextByCardId: {},
      skillTexts: {},
    };
  }

  const characters = transformCharacters(gameDatabase);
  const growth = transformCardGrowth(gameDatabase);
  const liveSkills = transformLiveSkillData(gameDatabase);
  const cardSkills = transformCardSkillData(gameDatabase);
  const connectData = transformSkillTreeConnectEffects(gameDatabase);
  const connectEffects: CardListPayload['connectEffects'] = {};
  const connectExtents: CardListPayload['connectExtents'] = {};
  for (const card of cards) {
    const id = card.skillTreeConnectEffectId;
    if (id === null || connectEffects[id]) continue;
    const levels = connectData.effects[id];
    if (!levels?.length) {
      throw new Error(
        `Card ${card.id} references missing SkillTreeConnectEffect ${id} in skill_tree_connect_effect_id`,
      );
    }
    connectEffects[id] = levels.map((level) => {
      const extentGroupId = level.skillTreeConnectEffectExtentGroupId;
      const extent = connectData.extents[extentGroupId];
      if (!extent?.length) {
        throw new Error(
          `SkillTreeConnectEffect ${id} level ${level.level} references missing SkillTreeConnectEffectExtent ${extentGroupId}`,
        );
      }
      connectExtents[extentGroupId] = extent;
      return {
        level: level.level,
        extentGroupId,
        description: level.description,
      };
    });
  }
  const charactersById = new Map(
    characters.map((character) => [character.id, character]),
  );

  const cardCostumeIds = costumeIdsForCards(
    cards,
    characters,
    liveSkills.costumes,
  );
  const projected = projectCardListSkills(
    liveSkills,
    cardSkills,
    cards,
    new Set(cardCostumeIds.values()),
  );
  for (const skill of Object.values(projected.skills.leaderSkills)) {
    for (const locale of gameLocales) {
      composeCostumeSkillDescription(
        skill,
        projected.skills,
        locale,
        (reason) =>
          log('warn', 'leader skill description incomplete', {
            locale,
            reason,
            skill: skill.id,
          }),
      );
    }
  }
  const cardList = cards.map((card): CardListItemData => {
    const character = charactersById.get(card.characterId);
    if (!character) {
      throw new Error(
        `Card ${card.id} references missing Character ${card.characterId}`,
      );
    }

    const levelLimitRows = growth.levelLimits[card.growth.levelLimitGroupId];
    if (!levelLimitRows?.length) {
      throw new Error(
        `Card ${card.id} references missing CardLevelLimit group ${card.growth.levelLimitGroupId}`,
      );
    }
    const level = Math.max(...levelLimitRows.map((row) => row.levelLimit));
    const levelRow = growth.levels[card.growth.levelGroupId]?.find(
      (row) => row.level === level,
    );
    if (!levelRow) {
      throw new Error(
        `Card ${card.id} has no CardLevel row for group ${card.growth.levelGroupId} at level ${level}`,
      );
    }
    if (!growth.potentials[card.growth.potentialGroupId]?.length) {
      throw new Error(
        `Card ${card.id} references missing CardPotential group ${card.growth.potentialGroupId}`,
      );
    }

    return {
      id: card.id,
      addedAt: null,
      removedAt: null,
      characterId: card.characterId,
      costumeId: cardCostumeIds.get(card.id)!,
      livePassiveSkillId: card.livePassiveSkillId,
      liveActiveSkillId: card.liveActiveSkillId,
      liveSpecialSkillId: card.liveSpecialSkillId,
      skillTreeConnectEffectId: card.skillTreeConnectEffectId,
      characterOrder: character.order,
      characterAssetId: character.assetId,
      name: card.name,
      characterName: character.name,
      rarity: card.rarity,
      attributeType: card.attributeType,
      assetId: card.assetId,
      images: cardImages(noAssets, card.assetId),
      order: card.order,
      level,
      ...calculateCardListStats(card, levelRow.parameterBaseValue, growth),
    };
  });
  const searchTextByCardId = buildCardSearchTextById({
    cards: cardList,
    ...projected,
    connectEffects,
  });
  return {
    cards: cardList,
    ...projected,
    connectEffects,
    connectExtents,
    searchTextByCardId,
    skillTexts: buildCardSkillTexts({ cards: cardList, ...projected }),
  };
}

function emptySkills(): CardListSkillData {
  return {
    leaderSkills: {},
    passiveSkills: {},
    activeSkills: {},
    specialSkills: {},
    effects: {},
    activeEffects: {},
    triggers: {},
    targets: [],
    catalog: {
      templates: {},
      labels: { character: {}, group: {}, attribute: {}, judgement: {} },
    },
  };
}
