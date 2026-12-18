import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  bpmBounds,
  emptyMusicFilters,
  levelBounds,
  matchesMusic,
  type MusicFilters,
  musicFiltersQuery,
  musicSearchText,
  parseMusicFilters,
  sortMusic,
} from '../app/utils/music-list.ts';
import { type MusicItem, newestMusic } from '../app/utils/music.ts';

const chart = (level: number, notes: number, scrollChanges = 0) => ({
  efficiency: null,
  level,
  notes,
  stats: { averageNps: notes / 100, scrollChanges },
});

/** A song with only the fields the list reads. */
const song = (id: string, patch: Record<string, unknown> = {}): MusicItem =>
  ({
    atLaunch: false,
    bpm: { main: 150, variable: false },
    category: 'original',
    characterIds: ['chr-00015'],
    credits: { arranger: 'C', composer: 'B', lyricist: 'A' },
    difficulties: {
      easy: chart(5, 100),
      expert: chart(26, 700),
      hard: chart(18, 500),
      normal: chart(10, 300),
    },
    id,
    length: 120_000,
    mv: { live: false, mv: true, slides: true },
    obtain: 'free',
    order: Number(id.slice(1)),
    releasedAt: '2026-01-01T15:00:00.000Z',
    singer: 'Singer',
    singerType: 'solo',
    streamingMute: false,
    title: id,
    titleJa: null,
    titleRubyJa: null,
    ...patch,
  }) as unknown as MusicItem;

const filters = (patch: Partial<MusicFilters> = {}): MusicFilters => ({
  ...emptyMusicFilters(),
  ...patch,
});
const context = { searchText: {} };

test('the URL round-trips filters and leaves defaults out', () => {
  assert.deepEqual(musicFiltersQuery(emptyMusicFilters()), {});
  const query = {
    bpm: '72-180',
    cat: 'cover,original',
    chart: 'scroll',
    chr: '30,15',
    diff: 'hard',
    dir: 'asc',
    lv: 'expert.26-28,hard.25-26',
    mv: 'none',
    obtain: 'shop',
    q: 'miko',
    singer: 'solo',
    sort: 'notes',
    stream: 'muted',
  };
  const parsed = parseMusicFilters(query);
  assert.deepEqual(parsed.chr, ['chr-00030', 'chr-00015']);
  assert.deepEqual(parsed.cat, ['original', 'cover']);
  assert.deepEqual(parsed.lv, { expert: [26, 28], hard: [25, 26] });
  assert.deepEqual(musicFiltersQuery(parsed), {
    ...query,
    cat: 'original,cover',
    lv: 'hard.25-26,expert.26-28',
  });
});

test('bad URL values fall back to the defaults', () => {
  const parsed = parseMusicFilters({
    bpm: 'fast',
    cat: 'rock',
    chr: 'x',
    diff: 'lunatic',
    lv: 'expert.a-b,master.1-2',
    sort: 'random',
  });
  assert.deepEqual(parsed, emptyMusicFilters());
  // A reversed range is ordered; title sorts A→Z by default.
  assert.deepEqual(parseMusicFilters({ bpm: '200-100' }).bpm, [100, 200]);
  assert.equal(parseMusicFilters({ sort: 'title' }).dir, 'asc');
  assert.deepEqual(musicFiltersQuery(parseMusicFilters({ sort: 'title' })), {
    sort: 'title',
  });
});

test('filters combine with AND, options within one with OR', () => {
  const a = song('m0001');
  const b = song('m0002', {
    category: 'cover',
    characterIds: ['chr-00030'],
    mv: { live: true, mv: false, slides: false },
    streamingMute: true,
  });
  const c = song('m0003', {
    bpm: { main: 199.6, variable: true },
    difficulties: { ...a.difficulties, expert: chart(30, 1200, 3) },
    mv: { live: false, mv: false, slides: false },
  });
  const pass = (f: Partial<MusicFilters>) =>
    [a, b, c]
      .filter((item) => matchesMusic(item, filters(f), context))
      .map((item) => item.id);
  assert.deepEqual(pass({}), ['m0001', 'm0002', 'm0003']);
  assert.deepEqual(pass({ chr: ['chr-00030', 'chr-00099'] }), ['m0002']);
  assert.deepEqual(pass({ cat: ['cover'] }), ['m0002']);
  assert.deepEqual(pass({ chart: ['tempo', 'scroll'] }), ['m0003']);
  assert.deepEqual(pass({ bpm: [151, 200] }), ['m0003']);
  assert.deepEqual(pass({ mv: ['none'] }), ['m0003']);
  assert.deepEqual(pass({ mv: ['live', 'mv'] }), ['m0001', 'm0002']);
  assert.deepEqual(pass({ stream: ['muted'] }), ['m0002']);
  // Level ranges pass when any set difficulty is in its range.
  assert.deepEqual(pass({ lv: { expert: [28, 31] } }), ['m0003']);
  assert.deepEqual(pass({ lv: { easy: [5, 5], expert: [28, 31] } }), [
    'm0001',
    'm0002',
    'm0003',
  ]);
  assert.deepEqual(pass({ cat: ['cover'], stream: ['normal'] }), []);
  // `skip` leaves one filter out, for that menu's counts.
  assert.equal(
    matchesMusic(b, filters({ cat: ['original'] }), context, 'cat'),
    true,
  );
});

test('keywords match every word against the search text', () => {
  const songs = [
    song('m0001', { title: 'Ｓｈｉｎｙ Day' }),
    song('m0002', { characterIds: ['chr-00030'] }),
  ];
  const names: Record<string, string[]> = {
    'chr-00015': ['さくらみこ', 'Sakura Miko'],
    'chr-00030': ['猫又おかゆ'],
  };
  const searchText = musicSearchText([songs], (id) => names[id] ?? []);
  const found = (q: string) =>
    songs
      .filter((item) => matchesMusic(item, filters({ q }), { searchText }))
      .map((item) => item.id);
  assert.deepEqual(found('shiny miko'), ['m0001']);
  assert.deepEqual(found('おかゆ'), ['m0002']);
  assert.deepEqual(found('a'), ['m0001', 'm0002']);
  assert.deepEqual(found('nobody'), []);
});

test('sorts put missing values last and break ties by release', () => {
  const collator = new Intl.Collator('en');
  const launch = song('m0001', { atLaunch: true, title: 'b' });
  const newer = song('m0002', {
    releasedAt: '2026-06-01T15:00:00.000Z',
    title: 'a',
  });
  const noBpm = song('m0003', { bpm: null, title: 'c' });
  const ids = (sort: Partial<MusicFilters>) =>
    sortMusic([launch, newer, noBpm], { ...filters(), ...sort }, collator).map(
      (item) => item.id,
    );
  assert.deepEqual(ids({}), ['m0002', 'm0003', 'm0001']);
  assert.deepEqual(ids({ dir: 'asc' }), ['m0001', 'm0003', 'm0002']);
  assert.deepEqual(ids({ dir: 'asc', sort: 'title' }), [
    'm0002',
    'm0001',
    'm0003',
  ]);
  // Same BPM: newest release first; no BPM last in both directions.
  assert.deepEqual(ids({ sort: 'bpm' }), ['m0002', 'm0001', 'm0003']);
  assert.deepEqual(ids({ dir: 'asc', sort: 'bpm' }), [
    'm0002',
    'm0001',
    'm0003',
  ]);
});

test('bounds cover the levels and rounded main BPMs', () => {
  const songs = [
    song('m0001', { bpm: { main: 72.4, variable: false } }),
    song('m0002', {
      bpm: { main: 332.6, variable: false },
      difficulties: { ...song('m0').difficulties, expert: chart(31, 900) },
    }),
  ];
  assert.deepEqual(bpmBounds(songs), [72, 333]);
  assert.deepEqual(levelBounds(songs).expert, [26, 31]);
  assert.deepEqual(levelBounds([]).easy, [1, 1]);
});

test('the list preview shows the newest songs and the latest batch', () => {
  const at = (day: number) =>
    `2026-12-${String(day).padStart(2, '0')}T15:00:00.000Z`;
  const songs = [
    song('m0001', { atLaunch: true, releasedAt: '2022-12-31T15:00:00.000Z' }),
    song('m0002', { releasedAt: at(1) }),
    song('m0003', { releasedAt: at(12) }),
    song('m0004', { releasedAt: at(12) }),
    song('m0005', { releasedAt: at(5) }),
    song('m0006', { releasedAt: at(3) }),
  ];
  const latest = newestMusic(songs);
  assert.deepEqual(
    latest.songs.map((item) => item.id),
    ['m0004', 'm0003', 'm0005', 'm0006', 'm0002'],
  );
  assert.deepEqual(latest.batch, { count: 2, releasedAt: at(12) });
  // Only launch songs: no batch to name.
  assert.equal(newestMusic(songs.slice(0, 1)).batch, null);
});
