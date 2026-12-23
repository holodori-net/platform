import { is } from 'drizzle-orm';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { gameLocales } from '../language.ts';
import * as cardGrowth from '../source/schema/card-growth.ts';
import * as cardSkills from '../source/schema/card-skills.ts';
import * as cards from '../source/schema/cards.ts';
import * as characterGroups from '../source/schema/character-groups.ts';
import * as characterVoices from '../source/schema/character-voices.ts';
import * as characters from '../source/schema/characters.ts';
import * as liveSkillEffectTargets from '../source/schema/live-skill-effect-targets.ts';
import * as liveSkills from '../source/schema/live-skills.ts';
import * as memberPages from '../source/schema/member-pages.ts';
import * as music from '../source/schema/music.ts';
import * as skillTreeConnectEffects from '../source/schema/skill-tree-connect-effects.ts';

/** Every master table the data build reads, with the columns it declares. */
export const sourceTables = [
  cardGrowth,
  cardSkills,
  cards,
  characterGroups,
  characterVoices,
  characters,
  liveSkillEffectTargets,
  liveSkills,
  memberPages,
  music,
  skillTreeConnectEffects,
]
  .flatMap((module) => Object.values(module))
  .filter((value): value is SQLiteTable => is(value, SQLiteTable))
  .map((table) => {
    const { columns, name } = getTableConfig(table);
    return {
      columns: columns.map((column) => ({
        // The JSON leaves out a field at its default, which a required
        // column stores as zero or the empty string.
        fallback: !column.notNull
          ? null
          : column.getSQLType() === 'integer'
            ? 0
            : '',
        name: column.name,
      })),
      name,
    };
  });

/**
 * A JSON value the way `master.sqlite` stores it: an enum (`{ name, number }`)
 * as its number, a boolean as 0 or 1, and any other object or array as JSON
 * text.
 */
function stored(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value !== 'object')
    throw new Error(`cannot store ${typeof value}`);
  const keys = Object.keys(value);
  if (
    keys.length === 2 &&
    'name' in value &&
    'number' in value &&
    typeof value.number === 'number'
  )
    return value.number;
  return JSON.stringify(value);
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

function readRows(path: string): Record<string, unknown>[] {
  if (!existsSync(path)) return [];
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>[];
}

/**
 * Writes a SQLite database the data build can read from a directory of JSON
 * tables: `tables/{Table}.json`, and `languages/{language}/{Table}.json` for
 * the text tables. Only the tables and columns the build reads are written.
 *
 * This reads the masters published before `master.sqlite` files were kept.
 */
export function sqliteFromTables(directory: string, path: string): void {
  const database = new DatabaseSync(path);
  try {
    database.exec('BEGIN');
    for (const { columns, name } of sourceTables) {
      database.exec(
        `CREATE TABLE ${quoted(name)} (${columns.map((column) => quoted(column.name)).join(',')})`,
      );
      const insert = database.prepare(
        `INSERT INTO ${quoted(name)} VALUES (${columns.map(() => '?').join(',')})`,
      );
      const sources = name.startsWith('Lang')
        ? gameLocales.map((language) => ({
            extra: { language } as Record<string, unknown>,
            file: join(directory, 'languages', language, `${name}.json`),
          }))
        : [{ extra: {}, file: join(directory, 'tables', `${name}.json`) }];
      for (const { extra, file } of sources)
        for (const row of readRows(file))
          insert.run(
            ...columns.map(
              ({ fallback, name: column }) =>
                stored({ ...row, ...extra }[column]) ?? fallback,
            ),
          );
    }
    database.exec('COMMIT');
  } finally {
    database.close();
  }
}
