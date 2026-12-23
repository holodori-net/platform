import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { LocalizedText } from '../../model/localized-text.ts';
import type { GameDatabase } from '../database.ts';

import { gameLocales } from '../../language.ts';

interface TextRow {
  id: string;
  language: string;
  text: null | string;
}

/**
 * Reads a whole text table (`Lang…`) and gives the text of an id. A
 * translation the game has not written is empty, and so is a text it does
 * not have: readers fall back to the Japanese, and neither stops the build.
 */
export function readTexts(
  database: GameDatabase,
  table: { $inferSelect: TextRow } & SQLiteTable,
): (id: null | string) => LocalizedText {
  const texts = new Map<string, Map<string, string>>();
  for (const { id, language, text } of database
    .select()
    .from(table)
    .all() as TextRow[]) {
    if (text === null) continue;
    let found = texts.get(id);
    if (!found) texts.set(id, (found = new Map()));
    found.set(language, text);
  }
  return (id) => {
    const found = id === null ? undefined : texts.get(id);
    return Object.fromEntries(
      gameLocales.map((locale) => [locale, found?.get(locale) ?? '']),
    ) as LocalizedText;
  };
}
