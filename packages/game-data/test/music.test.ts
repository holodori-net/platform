import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { payloadSchemas, sqliteFromTables } from '../src/index.ts';
import { buildMusic, musicChanges } from '../src/model/music.ts';
import { withGameDatabase } from '../src/source/database.ts';
import { readMusic } from '../src/source/music.ts';

const enumValue = (name: string, number: number) => ({ name, number });
const difficulty = (id: string, type: number, level: number) => ({
  chart_asset_id: `chart_${id}_${type}`,
  difficulty_level: level,
  difficulty_type: enumValue('MUSIC_DIFFICULTY_TYPE', type),
  music_id: id,
});
const chartRow = (id: string, type: number, combo: number) => ({
  difficulty_type: enumValue('MUSIC_DIFFICULTY_TYPE', type),
  full_combo_note_count: combo,
  music_id: id,
  score_coefficient_permyriad_multiply: type === 4 ? 10500 : 10000,
});
const song = (id: string, fields: Record<string, unknown>) => ({
  arranger_lang_id: `la-music_arranger-${id}`,
  asset_id: id,
  id,
  category_type: enumValue('MUSIC_CATEGORY_TYPE_ORIGINAL', 1),
  character_group_display_name_lang_id: `la-singer_name-${id}`,
  character_ids: ['chr-00001'],
  chorus_end_millisecond: 2000,
  chorus_start_millisecond: 1000,
  composer_lang_id: `la-music_composer-${id}`,
  jacket_asset_id: id,
  live_score_coefficient_permil: 5,
  lyricist_lang_id: `la-music_lyricist-${id}`,
  music_singer_type: enumValue('MUSIC_SINGER_TYPE_SOLO', 1),
  playing_seconds: 120,
  release_type: enumValue('MUSIC_RELEASE_TYPE_PRESET', 1),
  start_time: '1672498800000',
  title_lang_id: `la-music_title-${id}`,
  title_ruby_lang_id: `la-music_title_ruby-${id}`,
  ...fields,
});

/** Two taps a second apart, the first starting special skill 1. */
const expertChart = [
  '#MUSIC_ID m0001',
  '#SCORE_LEVEL 20',
  '#FULL_COMBO_NOTE_COUNT 2',
  '#NORMAL_NOTE_COUNT 2',
  '#FLICK_NOTE_COUNT 0',
  '#LONG_START_NOTE_COUNT 0',
  '#LONG_END_NOTE_COUNT 0',
  '#LONG_FLICK_END_NOTE_COUNT 0',
  '#LONG_RELAY_NOTE_COUNT 0',
  '#LONG_CONTINUE_NOTE_COUNT 0',
  '#DAMAGE_NOTE_COUNT 0',
  '#GHOST_NOTE_COUNT 0',
  '#BPM01:120',
  '#00002:4',
  '#00008:01',
  '#0000B:01',
  '#00012:1400',
  '#00016:0014',
  '',
].join('\n');

function withMaster<T>(run: (path: string) => T): T {
  const directory = mkdtempSync(join(tmpdir(), 'holodori-music-'));
  try {
    const write = (file: string, rows: unknown[]) => {
      mkdirSync(join(directory, file, '..'), { recursive: true });
      writeFileSync(join(directory, file), JSON.stringify(rows));
    };
    write('tables/Music.json', [
      song('m0002', {
        category_type: enumValue('MUSIC_CATEGORY_TYPE_COVER', 2),
        copyright: 'Licensed',
        lock_description_lang_id: 'la-music_lock_description-m0002',
        order: 2,
        release_type: enumValue('MUSIC_RELEASE_TYPE_REWARD', 3),
        start_time: '1785207600000',
      }),
      song('m0001', { mv_url: 'https://example.com/mv', order: 1 }),
      song('m9999', { is_tutorial: true, order: 0 }),
    ]);
    write(
      'tables/MusicDifficulty.json',
      ['m0001', 'm0002', 'm9999'].flatMap((id) =>
        [1, 2, 3, 4].map((type) => difficulty(id, type, type * 7)),
      ),
    );
    write(
      'tables/MusicDifficultyChart.json',
      ['m0001', 'm0002', 'm9999'].flatMap((id) =>
        [1, 2, 3, 4].map((type) => chartRow(id, type, 2)),
      ),
    );
    write('tables/MusicMv.json', [
      {
        music_id: 'm0001',
        music_mv_category_id: 'music_mv_category-mv',
        mv_asset_id: 'm0001-mv-01',
        number: 1,
        order: 1,
        thumbnail_asset_id: 'm0001-mv-01',
      },
      {
        music_id: 'm0001',
        music_mv_category_id: 'music_mv_category-mv_light',
        number: 2,
        order: 2,
        slide_mv_asset_count: 2,
        slide_mv_asset_id: 'm0001-mv-01',
        thumbnail_asset_id: 'm0001-mv-01',
      },
    ]);
    write('tables/AssetStreamingMute.json', [
      { asset_id: 'music_short_m0002' },
    ]);
    write('tables/ParkQuest.json', [
      {
        id: 'quest-chr-00001',
        type: enumValue('PARK_QUEST_TYPE_CHARACTER', 2),
      },
    ]);
    write('tables/ParkQuestStep.json', [
      {
        park_quest_id: 'quest-chr-00001',
        rewards: [
          {
            quantity: '1',
            resource_id: 'm0002',
            resource_type: enumValue('RESOURCE_TYPE_MUSIC', 16),
          },
        ],
        step: 3,
        step_group_number: 1,
      },
    ]);
    const texts = (language: string) =>
      ['m0001', 'm0002', 'm9999'].flatMap((id) => [
        { id: `la-music_title-${id}`, text: `${language} ${id}` },
        { id: `la-music_title_ruby-${id}`, text: `ruby ${id}` },
        { id: `la-singer_name-${id}`, text: `singer ${language}` },
        { id: `la-music_lyricist-${id}`, text: 'Lyricist' },
        // The game leaves some credits empty.
        { id: `la-music_arranger-${id}` },
        ...(language === 'jpn'
          ? [{ id: `la-music_composer-${id}`, text: 'Composer' }]
          : []),
        { id: `la-music_lock_description-${id}`, text: `unlock ${language}` },
      ]);
    for (const language of ['jpn', 'eng', 'ind', 'kor', 'cht', 'chs'])
      write(`languages/${language}/LangMusic.json`, texts(language));
    const path = join(directory, 'master.sqlite');
    sqliteFromTables(directory, path);
    return run(path);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

const resolve = (rule: string, id: string, variant = 'default') =>
  // m0002's audio has no AAC copy (an older asset revision).
  variant === 'aac' && id === 'music_short_m0002'
    ? null
    : `${rule}/${id}/${variant}`;

test('songs are listed in game order with their unlock, media and texts', () => {
  const built = withMaster((path) =>
    withGameDatabase(
      (database) =>
        buildMusic(readMusic(database), resolve, (id) =>
          id === 'm0001_expert' ? expertChart : null,
        ),
      path,
    ),
  );
  const [first, second] = built.list.music;
  assert.equal(built.list.music.length, 2);
  assert.equal(first?.id, 'm0001');
  assert.equal(first?.atLaunch, true);
  assert.equal(first?.obtain, 'free');
  assert.equal(first?.unlock, null);
  assert.equal(first?.title.cht, 'cht m0001');
  assert.equal(first?.titleJa, 'jpn m0001');
  // The AAC copy when the revision has one, else the FLAC.
  assert.equal(first?.audio, 'music-audio/music_short_m0001/aac');
  assert.equal(second?.audio, 'music-audio/music_short_m0002/default');
  assert.deepEqual(first?.mv, { live: false, mv: true, slides: 2 });
  assert.deepEqual(first?.chorus, { end: 2000, start: 1000 });
  // Missing credits fall back to Japanese; an empty one is null.
  assert.equal(first?.credits.composer?.eng, 'Composer');
  assert.equal(first?.credits.arranger, null);
  assert.equal(second?.obtain, 'memberQuest');
  assert.equal(second?.unlock?.eng, 'unlock eng');
  assert.equal(second?.category, 'cover');
  assert.equal(second?.streamingMute, true);
  assert.equal(second?.copyright, 'Licensed');
  assert.equal(second?.releasedAt, '2026-07-28T03:00:00.000Z');
  assert.equal(second?.atLaunch, false);

  const expert = first?.difficulties.expert;
  assert.equal(expert?.level, 28);
  assert.equal(expert?.chartCoefficient, 1.05);
  assert.deepEqual(expert?.stats?.groups, { flick: 0, hold: 0, tap: 2 });
  // Song coefficient 1 + 0.005 × 23; one skill window holds both taps.
  assert.equal(expert?.efficiency?.songCoefficient, 1.115);
  assert.equal(expert?.efficiency?.skillShare, 1);
  assert.deepEqual(expert?.efficiency?.skills, [
    { counts: [2, 0, 0], start: 0 },
  ]);
  assert.equal(first?.difficulties.easy.stats, null);
  assert.equal(first?.bpm?.main, 120);

  const detail = built.details.get('m0001');
  assert.deepEqual(detail?.media.slides[1], {
    image: 'music-mv-slide/m0001-mv-01_002/default',
    thumbnail: 'music-mv-slide/m0001-mv-01_002/thumb-320',
  });
  assert.deepEqual(detail?.scoring.expert?.times, [0, 1000]);
  assert.deepEqual([...built.previews.keys()], ['m0001_expert']);
  assert.ok(payloadSchemas.MusicList.safeParse(built.list).success);
  assert.ok(payloadSchemas.MusicDetail.safeParse(detail).success);
});

test('an unreadable chart is left out and named', () => {
  const wrongCombo = expertChart.replace(
    'COUNT 2\n#NORMAL',
    'COUNT 3\n#NORMAL',
  );
  const built = withMaster((path) =>
    withGameDatabase(
      (database) =>
        buildMusic(readMusic(database), resolve, (id) =>
          id === 'm0001_expert'
            ? expertChart
            : id === 'm0002_expert'
              ? wrongCombo
              : id === 'm0002_hard'
                ? 'not a chart'
                : null,
        ),
      path,
    ),
  );
  assert.equal(built.problems.length, 2);
  assert.match(built.problems[0]!, /^chart m0002_hard left out: /);
  assert.match(built.problems[1]!, /^chart m0002_expert left out: .*combo/);
  assert.deepEqual([...built.previews.keys()], ['m0001_expert']);
  assert.equal(built.list.music[1]?.difficulties.expert.stats, null);
  assert.equal(built.details.get('m0002')?.scoring.expert, null);
  assert.ok(payloadSchemas.MusicList.safeParse(built.list).success);
});

test('changes list the songs added and removed, in list order', () => {
  const songs = (...ids: string[]) => ({ music: ids.map((id) => ({ id })) });
  assert.deepEqual(musicChanges(songs('c', 'a', 'd'), songs('a', 'b')), {
    added: ['c', 'd'],
    removed: ['b'],
  });
});
