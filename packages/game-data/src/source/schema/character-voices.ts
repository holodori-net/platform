import { integer, primaryKey, snakeCase, text } from 'drizzle-orm/sqlite-core';

export const characterVoice = snakeCase.table('CharacterVoice', {
  id: text().notNull().primaryKey(),
  characterId: text(),
  characterVoiceCategoryId: text(),
  nameLangId: text(),
  textLangId: text(),
  viewConditionGroupId: text(),
  voiceAssetId: text(),
  order: integer(),
});

export const langCharacterVoice = snakeCase.table(
  'LangCharacterVoice',
  {
    language: text().notNull(),
    id: text().notNull(),
    text: text(),
  },
  (table) => [primaryKey({ columns: [table.language, table.id] })],
);
