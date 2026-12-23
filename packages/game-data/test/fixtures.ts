import type { CardDetailPayload } from '../src/model/cards/detail.ts';
import type {
  CardListItemData,
  CardListPayload,
} from '../src/model/cards/list-data.ts';

import { gameLocales } from '../src/language.ts';
import {
  cardArtwork,
  cardMedia,
  memberImages,
  noAssets,
} from '../src/model/assets.ts';

/** `jpn` in Japanese and `eng` in every other locale (or `jpn` everywhere). */
export const text = (jpn: string, eng = jpn) =>
  Object.fromEntries(
    gameLocales.map((locale) => [locale, locale === 'jpn' ? jpn : eng]),
  ) as Record<(typeof gameLocales)[number], string>;

export function cardItem(
  id: string,
  overrides: Partial<CardListItemData> = {},
): CardListItemData {
  return {
    addedAt: null,
    assetId: null,
    attributeType: 1,
    characterAssetId: null,
    characterId: 'chr-1',
    characterName: text('一', 'One'),
    characterOrder: 1,
    costumeId: null,
    id,
    images: { full: null, thumbnail: null, vertical: null },
    level: 60,
    liveActiveSkillId: `active-${id}`,
    livePassiveSkillId: `passive-${id}`,
    liveSpecialSkillId: `special-${id}`,
    name: text(id),
    order: 1,
    rarity: 3,
    removedAt: null,
    skillTreeConnectEffectId: null,
    specializations: [],
    stats: { performance: 1, sense: 1, technique: 1 },
    total: 3,
    ...overrides,
  };
}

export const emptySkills = (): CardListPayload['skills'] => ({
  activeEffects: {},
  activeSkills: {},
  catalog: {
    labels: { attribute: {}, character: {}, group: {}, judgement: {} },
    templates: {},
  },
  effects: {},
  leaderSkills: {},
  passiveSkills: {},
  specialSkills: {},
  targets: [],
  triggers: {},
});

/** A card list whose cards each have a search text and (empty) skill texts. */
export function cardList(
  cards: CardListItemData[],
  overrides: Partial<CardListPayload> = {},
): CardListPayload {
  return {
    cards,
    connectEffects: {},
    connectExtents: {},
    costumes: {},
    searchTextByCardId: Object.fromEntries(
      cards.map((card) => [card.id, card.id]),
    ),
    skills: emptySkills(),
    skillTexts: Object.fromEntries(
      cards.map((card) => [
        card.id,
        { active: [], leader: null, passive: [], special: [] },
      ]),
    ),
    ...overrides,
  };
}

export function cardDetail(card: CardListItemData): CardDetailPayload {
  return {
    artwork: cardArtwork(noAssets),
    card: { ...card, assetType: 1 },
    characterGroups: [],
    characterImages: memberImages(noAssets, null),
    connectEffects: {},
    connectExtents: {},
    costumes: {},
    growth: {
      levelLimits: [],
      levels: [],
      potentials: [],
      weightsPermil: { performance: 1, sense: 1, technique: 1 },
    },
    lastSeen: null,
    media: cardMedia(noAssets, null, null),
    obtain: null,
    skillIcons: { active: {}, passive: {} },
    skills: emptySkills(),
    skillText: { active: [], leader: null, passive: [], special: [] },
    voiceAssetId: null,
    voices: [],
  };
}
