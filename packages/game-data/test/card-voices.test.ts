import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { sqliteFromTables } from '../src/index.ts';
import { readCardVoices } from '../src/source/card-voices.ts';
import { withGameDatabase } from '../src/source/database.ts';

const languages = ['jpn', 'eng', 'ind', 'kor', 'cht', 'chs'];

const voice = (
  line: string,
  order: number,
  category: null | string,
  card = 'card-1',
) => ({
  character_voice_category_id:
    category && `character_voice_category-${category}`,
  id: `cv-${line}`,
  name_lang_id: `la-name-${line}`,
  order,
  text_lang_id: `la-text-${line}`,
  view_condition_group_id: `cd-obtain-${card}`,
  voice_asset_id: `vo-${line}`,
});

test('a card’s voices are its listed lines, by kind and the game’s order', () => {
  const directory = mkdtempSync(join(tmpdir(), 'holodori-voices-'));
  try {
    const write = (file: string, rows: unknown[]) => {
      mkdirSync(dirname(join(directory, file)), { recursive: true });
      writeFileSync(join(directory, file), JSON.stringify(rows));
    };
    write('tables/CharacterVoice.json', [
      voice('sp', 503, 'live'),
      voice('bloom-2', 202, 'member'),
      voice('bloom-1', 201, 'member'),
      voice('talk', 206, 'member'),
      voice('start', 501, 'live'),
      // An exchange between two members is in no category of the voice list.
      voice('duet', 600, null),
      { ...voice('greeting', 1, 'member'), view_condition_group_id: null },
      voice('other', 206, 'member', 'card-2'),
    ]);
    for (const language of languages)
      write(
        `languages/${language}/LangCharacterVoice.json`,
        ['sp', 'bloom-2', 'bloom-1', 'talk', 'start', 'duet', 'other'].flatMap(
          (line) => [
            { id: `la-name-${line}`, text: `【Card 【A】 Name】 ${line} ` },
            // The game has not translated this line yet.
            line === 'start' && language === 'cht'
              ? { id: `la-text-${line}` }
              : { id: `la-text-${line}`, text: `${language}\n${line}` },
          ],
        ),
      );
    const path = join(directory, 'master.sqlite');
    sqliteFromTables(directory, path);
    const voices = withGameDatabase(
      (database) => readCardVoices(database, new Set(['cv-talk'])),
      path,
    );
    assert.deepEqual([...voices.keys()].sort(), ['card-1', 'card-2']);
    const lines = voices.get('card-1')!;
    assert.deepEqual(
      lines.map(({ id, kind }) => [id, kind]),
      [
        ['cv-talk', 'detail'],
        ['cv-start', 'live'],
        ['cv-sp', 'live'],
        ['cv-bloom-1', 'bloom'],
        ['cv-bloom-2', 'bloom'],
      ],
    );
    assert.equal(lines[0]!.name.eng, 'talk');
    assert.equal(lines[0]!.text.cht, 'cht\ntalk');
    assert.equal(lines[0]!.textJa, 'jpn\ntalk');
    assert.equal(lines[0]!.voiceAssetId, 'vo-talk');
    assert.equal(lines[1]!.text.cht, '');
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});
