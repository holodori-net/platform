import { integer, primaryKey, snakeCase, text } from 'drizzle-orm/sqlite-core';

export const music = snakeCase.table('Music', {
  id: text().notNull().primaryKey(),
  titleLangId: text().notNull(),
  titleRubyLangId: text().notNull(),
  lyricistLangId: text(),
  composerLangId: text(),
  arrangerLangId: text(),
  jacketAssetId: text().notNull(),
  startTime: text(),
  playingSeconds: integer().notNull(),
  categoryType: integer().notNull(),
  liveScoreCoefficientPermil: integer(),
  releaseType: integer().notNull(),
  lockDescriptionLangId: text(),
  isTutorial: integer(),
  mvUrl: text(),
  copyright: text(),
  musicSingerType: integer().notNull(),
  characterIds: text(),
  characterGroupDisplayNameLangId: text(),
  chorusStartMillisecond: integer(),
  chorusEndMillisecond: integer(),
  assetId: text().notNull(),
  order: integer().notNull(),
});

export const langMusic = snakeCase.table(
  'LangMusic',
  {
    language: text().notNull(),
    id: text().notNull(),
    text: text(),
  },
  (table) => [primaryKey({ columns: [table.language, table.id] })],
);

export const musicDifficulty = snakeCase.table(
  'MusicDifficulty',
  {
    musicId: text().notNull(),
    difficultyType: integer().notNull(),
    difficultyLevel: integer().notNull(),
    chartAssetId: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.musicId, table.difficultyType] })],
);

export const musicDifficultyChart = snakeCase.table(
  'MusicDifficultyChart',
  {
    musicId: text().notNull(),
    difficultyType: integer().notNull(),
    fullComboNoteCount: integer().notNull(),
    scoreCoefficientPermyriadMultiply: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.musicId, table.difficultyType] })],
);

export const musicMv = snakeCase.table(
  'MusicMv',
  {
    musicId: text().notNull(),
    number: integer().notNull(),
    musicMvCategoryId: text().notNull(),
    mvAssetId: text(),
    slideMvAssetId: text(),
    slideMvAssetCount: integer(),
    thumbnailAssetId: text().notNull(),
    order: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.musicId, table.number] })],
);

export const assetStreamingMute = snakeCase.table('AssetStreamingMute', {
  assetId: text().notNull().primaryKey(),
});

export const parkQuest = snakeCase.table('ParkQuest', {
  id: text().notNull().primaryKey(),
  type: integer().notNull(),
});

export const parkQuestStep = snakeCase.table(
  'ParkQuestStep',
  {
    parkQuestId: text().notNull(),
    stepGroupNumber: integer().notNull(),
    step: integer().notNull(),
    rewards: text(),
  },
  (table) => [
    primaryKey({
      columns: [table.parkQuestId, table.stepGroupNumber, table.step],
    }),
  ],
);
