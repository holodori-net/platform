import { translateMusic } from '@holodori/og/music-messages';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { explainEfficiency } from '../app/utils/music-eff.ts';
import {
  formatBpm,
  formatEfficiency,
  formatLength,
  formatScoreShort,
  isNew,
  isReleased,
  type MusicItem,
  songPermil,
  weighted,
} from '../app/utils/music.ts';

const text = (
  key: Parameters<typeof translateMusic>[1],
  params?: Record<string, number | string>,
) => translateMusic('zh-TW', key, params);

// m0206 EXPERT as the boards show it (P2MusicStates 5).
const efficiency = {
  chartCoefficient: 1,
  comboBonus: 0.02389,
  counts: [429, 29, 132],
  fever: { counts: [77, 4, 27], end: 78_000, start: 58_000 },
  feverShare: 0.18,
  multiplier: 1.114,
  score: 420_445,
  skills: [
    { counts: [52, 2, 30], start: 14_000 },
    { counts: [60, 0, 41], start: 29_000 },
    { counts: [55, 2, 26], start: 44_000 },
    { counts: [42, 1, 24], start: 59_000 },
    { counts: [54, 2, 23], start: 74_000 },
  ],
  skillShare: 0.603,
  songCoefficient: 1.114,
};
const chart = (level: number) => ({
  chartCoefficient: 1,
  efficiency,
  level,
  notes: 590,
  stats: null,
});
const song = {
  atLaunch: false,
  bpm: { main: 140, max: 140, min: 140, segments: [], variable: false },
  difficulties: {
    easy: chart(6),
    expert: chart(24),
    hard: chart(19),
    normal: chart(12),
  },
  releasedAt: '2026-12-12T15:00:00.000Z',
} as unknown as MusicItem;

test('lengths, tempos and figures are written as the cards show them', () => {
  assert.equal(formatLength(144), '2:24');
  assert.equal(formatLength(90.4), '1:30');
  assert.equal(formatBpm(song.bpm), 'BPM 140');
  assert.equal(
    formatBpm({
      main: 120,
      max: 136.2,
      min: 101.8,
      segments: [],
      variable: true,
    }),
    'BPM 102–136',
  );
  assert.equal(formatEfficiency('score', 420_445), '420,445');
  assert.equal(formatEfficiency('skillShare', 0.6026), '60.3%');
  assert.equal(formatEfficiency('multiplier', 1.1136), '×1.114');
  assert.equal(formatScoreShort(420_445, 'zh-TW'), '42.0萬');
  assert.equal(weighted([429, 29, 132]), 472.65);
  assert.equal(songPermil({ songCoefficient: 1.114 }, 24), 6);
  assert.equal(songPermil({ songCoefficient: 1 }, 5), null);
});

test('upcoming songs are not released and NEW lasts seven days', () => {
  const opened = Date.parse('2026-12-12T15:00:00.000Z');
  assert.equal(isReleased(song, opened - 1), false);
  assert.equal(isReleased(song, opened), true);
  assert.equal(isNew(song, opened + 6 * 86_400_000), true);
  assert.equal(isNew(song, opened + 7 * 86_400_000), false);
  assert.equal(isNew({ ...song, atLaunch: true }, opened), false);
});

test('the efficiency notes spell out the calculation', () => {
  const sp = explainEfficiency(song, 'expert', 'skillShare', text);
  assert.ok(sp);
  assert.deepEqual(
    sp.rows.map((row) => row.value),
    [
      '429 × 1.0 = 429',
      '29 × 1.05 = 30.45',
      '132 × 0.1 = 13.2',
      '472.65',
      '57.10 ÷ 472.65 = 12.1%',
      '64.10 ÷ 472.65 = 13.6%',
      '59.70 ÷ 472.65 = 12.6%',
      '45.45 ÷ 472.65 = 9.6%',
      '58.40 ÷ 472.65 = 12.4%',
      '284.75 ÷ 472.65 = 60.3%',
    ],
  );
  assert.equal(sp.rows[4]?.label, 'SP1（0:14–0:24）');
  const fever = explainEfficiency(song, 'expert', 'feverShare', text);
  assert.equal(fever?.rows.at(-2)?.label, 'Fever 區間（0:58–1:18）');
  const multiplier = explainEfficiency(song, 'expert', 'multiplier', text);
  assert.equal(multiplier?.rows[0]?.value, '1 + 6‰ × (24 − 5) = 1.114');
  assert.equal(multiplier?.rows[2]?.value, '1.114 × 1.000 = ×1.114');
  const score = explainEfficiency(song, 'expert', 'score', text);
  assert.equal(score?.rows[0]?.label, 'EXPERT・Lv.24');
  assert.equal(
    score?.rows[1]?.value,
    '2.3 × 100,000 × 1.114 × 1.000 = 256,220',
  );
  assert.equal(
    score?.rows.at(-1)?.value,
    '256,220 × 1.02389 × 1.60300 ≈ 420,445',
  );
});

test('a chart without a fever range says so', () => {
  const none = {
    ...song,
    difficulties: {
      ...song.difficulties,
      easy: {
        ...chart(6),
        efficiency: { ...efficiency, fever: null, feverShare: null },
      },
    },
  } as MusicItem;
  const fever = explainEfficiency(none, 'easy', 'feverShare', text);
  assert.equal(fever?.title, '這張譜面沒有 Fever 區間。');
  assert.equal(fever?.rows.length, 0);
});
