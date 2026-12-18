import type { MusicMessageKey } from '@holodori/og/music-messages';

import {
  classWeights,
  difficultyName,
  type EfficiencyKey,
  formatClock,
  formatInteger,
  formatPercent,
  type MusicItem,
  songPermil,
  weighted,
} from './music.ts';

type Text = (
  key: MusicMessageKey,
  params?: Record<string, number | string>,
) => string;
type Efficiency = NonNullable<MusicItem['difficulties']['easy']['efficiency']>;

export interface EffRow {
  label: string;
  /** The total and result lines are bold; the result also gets a rule above. */
  strong?: 'result' | 'total';
  value: string;
}

export interface EffExplanation {
  note: string;
  rows: EffRow[];
  title: string;
}

/** The list's fixed conditions (see `charts/scoring.ts`). */
const LIST_SKILL_MS = 10_000;
const LIST_POWER = 100_000;
const BASE_FACTOR = 2.3;

/** Up to `digits` decimals, without trailing zeros ("30.45", "13.2", "429"). */
const trim = (value: number, digits = 2) =>
  Number(value.toFixed(digits)).toLocaleString('en-US', {
    maximumFractionDigits: digits,
  });
const fixed2 = (value: number) => value.toFixed(2);
const range = (start: number, end: number) =>
  `${formatClock(start)}–${formatClock(end)}`;

function classRows(counts: readonly number[], text: Text): EffRow[] {
  const labels: MusicMessageKey[] = [
    'eff.classTap',
    'eff.classFlick',
    'eff.classRelay',
  ];
  return [
    ...labels.map((key, i) => {
      const count = counts[i] ?? 0;
      const weight = classWeights[i]!;
      return {
        label: text(key),
        value: `${formatInteger(count)} × ${weight.toFixed(weight === 1.05 ? 2 : 1)} = ${trim(count * weight)}`,
      };
    }),
    {
      label: text('eff.total'),
      strong: 'total',
      value: trim(weighted(counts)),
    },
  ];
}

/** The song coefficient and how it comes from the level: "1 + 6‰ × (24 − 5) = 1.114". */
function songCoefficientText(efficiency: Efficiency, level: number) {
  const permil = songPermil(efficiency, level);
  const value = efficiency.songCoefficient.toFixed(3);
  return permil === null ? value : `1 + ${permil}‰ × (${level} − 5) = ${value}`;
}

/**
 * How one efficiency figure of one chart comes about, for the hover note
 * under the list's figures (P2MusicStates 5).
 */
export function explainEfficiency(
  song: MusicItem,
  difficulty: keyof MusicItem['difficulties'],
  key: EfficiencyKey,
  text: Text,
): EffExplanation | null {
  const data = song.difficulties[difficulty];
  const efficiency = data.efficiency;
  if (!efficiency) return null;
  const total = weighted(efficiency.counts);
  switch (key) {
    case 'feverShare': {
      const fever = efficiency.fever;
      if (!fever || efficiency.feverShare === null)
        return {
          note: text('eff.weightedNoteFever'),
          rows: [],
          title: text('eff.feverNone'),
        };
      const inside = weighted(fever.counts);
      return {
        note: text('eff.weightedNoteFever'),
        rows: [
          ...classRows(efficiency.counts, text),
          {
            label: text('eff.fever', { range: range(fever.start, fever.end) }),
            value: `${fixed2(inside)} ÷ ${trim(total)} = ${formatPercent(inside / total)}`,
          },
          {
            label: text('eff.result'),
            strong: 'result',
            value: `${fixed2(inside)} ÷ ${trim(total)} = ${formatPercent(efficiency.feverShare)}`,
          },
        ],
        title: text('eff.feverTitle'),
      };
    }
    case 'multiplier':
      return {
        note: text('eff.multiplierNote'),
        rows: [
          {
            label: text('eff.songCoefficient'),
            value: songCoefficientText(efficiency, data.level),
          },
          {
            label: text('eff.chartCoefficient'),
            value: efficiency.chartCoefficient.toFixed(3),
          },
          {
            label: text('eff.result'),
            strong: 'result',
            value: `${efficiency.songCoefficient.toFixed(3)} × ${efficiency.chartCoefficient.toFixed(3)} = ×${efficiency.multiplier.toFixed(3)}`,
          },
        ],
        title: text('eff.multiplierTitle'),
      };
    case 'score': {
      const base =
        BASE_FACTOR *
        LIST_POWER *
        efficiency.songCoefficient *
        efficiency.chartCoefficient;
      return {
        note: text('eff.listNote'),
        rows: [
          {
            label: `${difficultyName(difficulty)}・Lv.${data.level}`,
            value: '',
          },
          {
            label: text('eff.basePerPower'),
            value: `${BASE_FACTOR} × ${formatInteger(LIST_POWER)} × ${efficiency.songCoefficient.toFixed(3)} × ${efficiency.chartCoefficient.toFixed(3)} = ${formatInteger(base)}`,
          },
          {
            label: text('eff.songCoefficient'),
            value: songCoefficientText(efficiency, data.level),
          },
          {
            label: text('eff.combo'),
            value: `+${(efficiency.comboBonus * 100).toFixed(2)}%`,
          },
          {
            label: text('eff.skillPlus'),
            value: `+${formatPercent(efficiency.skillShare)}`,
          },
          {
            label: text('eff.result'),
            strong: 'result',
            value: `${formatInteger(base)} × ${(1 + efficiency.comboBonus).toFixed(5)} × ${(1 + efficiency.skillShare).toFixed(5)} ≈ ${formatInteger(efficiency.score)}`,
          },
        ],
        title: text('eff.scoreTitle'),
      };
    }
    case 'skillShare': {
      const windows = efficiency.skills.map((skill) => weighted(skill.counts));
      const inside = windows.reduce((sum, value) => sum + value, 0);
      return {
        note: text('eff.weightedNote'),
        rows: [
          ...classRows(efficiency.counts, text),
          ...efficiency.skills.map((skill, i) => ({
            label: text('eff.skill', {
              n: i + 1,
              range: range(skill.start, skill.start + LIST_SKILL_MS),
            }),
            value: `${fixed2(windows[i]!)} ÷ ${trim(total)} = ${formatPercent(windows[i]! / total)}`,
          })),
          {
            label: text('eff.result'),
            strong: 'result',
            value: `${fixed2(inside)} ÷ ${trim(total)} = ${formatPercent(efficiency.skillShare)}`,
          },
        ],
        title: text('eff.skillTitle'),
      };
    }
  }
}
