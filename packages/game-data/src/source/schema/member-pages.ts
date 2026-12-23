import { integer, primaryKey, snakeCase, text } from 'drizzle-orm/sqlite-core';

export const sdCostume = snakeCase.table('SdCostume', {
  id: text().notNull().primaryKey(),
  characterId: text(),
  nameLangId: text().notNull(),
  order: integer().notNull(),
});

/** What members hold in the park; rows without a member are props of scenes. */
export const parkAccessory = snakeCase.table('ParkAccessory', {
  id: text().notNull().primaryKey(),
  characterId: text(),
  nameLangId: text().notNull(),
  parkCharacterShopThumbnailAssetId: text(),
  order: integer().notNull(),
});

/** What members wear on the head in the park. */
export const sdCostumeHairAccessory = snakeCase.table(
  'SdCostumeHairAccessory',
  {
    id: text().notNull().primaryKey(),
    characterId: text().notNull(),
    nameLangId: text().notNull(),
    assetId: text().notNull(),
    thumbnailAssetId: text().notNull(),
    order: integer().notNull(),
  },
);

export const stamp = snakeCase.table('Stamp', {
  id: text().notNull().primaryKey(),
  assetId: text().notNull(),
  nameLangId: text().notNull(),
  order: integer().notNull(),
});

export const emblem = snakeCase.table('Emblem', {
  id: text().notNull().primaryKey(),
  assetId: text().notNull(),
  nameLangId: text().notNull(),
  order: integer().notNull(),
});

/** A membership of one member, or of two who share it. */
export const membership = snakeCase.table('Membership', {
  shopChargeItemSubscriptionShopChargeItemId: text().notNull().primaryKey(),
  characterIds: text(),
  characterCoinItemId: text(),
  stampIds: text(),
  thumbnailAssetId: text().notNull(),
});

export const item = snakeCase.table('Item', {
  id: text().notNull().primaryKey(),
  nameLangId: text(),
});

export const missionProgress = snakeCase.table('MissionProgress', {
  missionId: text().notNull(),
  threshold: integer().notNull(),
  rewards: text(),
});

/** An exchange of two members in a live (or a line of one on their own). */
export const liveDialogueVoice = snakeCase.table('LiveDialogueVoice', {
  id: text().notNull().primaryKey(),
  characterVoiceIds: text(),
  order: integer(),
});

const lang = <const Name extends string>(name: Name) =>
  snakeCase.table(
    name,
    {
      language: text().notNull(),
      id: text().notNull(),
      text: text(),
    },
    (table) => [primaryKey({ columns: [table.language, table.id] })],
  );

export const langSdCostume = lang('LangSdCostume');
export const langParkAccessory = lang('LangParkAccessory');
export const langSdCostumeHairAccessory = lang('LangSdCostumeHairAccessory');
export const langStamp = lang('LangStamp');
export const langEmblem = lang('LangEmblem');
export const langItem = lang('LangItem');
