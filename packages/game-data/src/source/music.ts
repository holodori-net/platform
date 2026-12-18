import type { GameDatabase } from './database.ts';

import { parseJsonArray } from './common/json-array.ts';
import {
  assetStreamingMute,
  langMusic,
  music,
  musicDifficulty,
  musicDifficultyChart,
  musicMv,
  parkQuest,
  parkQuestStep,
} from './schema/music.ts';

/** `MUSIC_DIFFICULTY_TYPE_*` by number. */
export const difficultyTypes = {
  1: 'easy',
  2: 'normal',
  3: 'hard',
  4: 'expert',
} as const;

/** `PARK_QUEST_TYPE_*` of the quests that unlock songs. */
const PARK_QUEST_TYPE_MAIN = 1;
const PARK_QUEST_TYPE_CHARACTER = 2;
const RESOURCE_TYPE_MUSIC = 'RESOURCE_TYPE_MUSIC';

export interface MusicSource {
  charts: (typeof musicDifficultyChart.$inferSelect)[];
  difficulties: (typeof musicDifficulty.$inferSelect)[];
  /** Text of `LangMusic` by language, then id; missing texts are absent. */
  langs: Map<string, Map<string, string>>;
  /** Asset ids that are muted while the game's streamer mode is on. */
  muted: Set<string>;
  mvs: (typeof musicMv.$inferSelect)[];
  /** The type of the park quest each reward song is unlocked by, by music id. */
  questTypes: Map<string, 'character' | 'main' | 'other'>;
  songs: (typeof music.$inferSelect)[];
}

interface Reward {
  resource_id?: string;
  resource_type?: { name?: string };
}

export function readMusic(database: GameDatabase): MusicSource {
  const songs = database.select().from(music).all();
  const langs = new Map<string, Map<string, string>>();
  for (const row of database.select().from(langMusic).all()) {
    if (row.text === null || row.text === '') continue;
    let texts = langs.get(row.language);
    if (!texts) langs.set(row.language, (texts = new Map()));
    texts.set(row.id, row.text);
  }
  const quests = new Map(
    database
      .select()
      .from(parkQuest)
      .all()
      .map((quest) => [quest.id, quest.type]),
  );
  const questTypes = new Map<string, 'character' | 'main' | 'other'>();
  for (const step of database.select().from(parkQuestStep).all()) {
    const rewards = parseJsonArray<Reward>(step.rewards, {
      field: 'rewards',
      rowId: `${step.parkQuestId}/${step.stepGroupNumber}/${step.step}`,
      table: 'ParkQuestStep',
    });
    for (const reward of rewards) {
      if (reward.resource_type?.name !== RESOURCE_TYPE_MUSIC) continue;
      if (!reward.resource_id) continue;
      const type = quests.get(step.parkQuestId);
      questTypes.set(
        reward.resource_id,
        type === PARK_QUEST_TYPE_CHARACTER
          ? 'character'
          : type === PARK_QUEST_TYPE_MAIN
            ? 'main'
            : 'other',
      );
    }
  }
  return {
    charts: database.select().from(musicDifficultyChart).all(),
    difficulties: database.select().from(musicDifficulty).all(),
    langs,
    mvs: database.select().from(musicMv).all(),
    muted: new Set(
      database
        .select()
        .from(assetStreamingMute)
        .all()
        .map((row) => row.assetId),
    ),
    questTypes,
    songs,
  };
}
