<script setup lang="ts">
import type { ChartScoring } from '@holodori/game-data/charts/scoring';
import type {
  MusicDifficulty,
  MusicDifficultyData,
} from '@holodori/game-data/model/music';

import { ChevronDown } from '@lucide/vue';

import {
  difficulties as detailDifficulties,
  difficultyChip,
} from '~/utils/music';
import {
  chartEfficiency,
  type ClassTally,
  DEFAULT_POWER,
  DEFAULT_SKILL_SECONDS,
  formatSeconds,
  formatTenths,
  parsePower,
  SKILL_SECONDS,
} from '~/utils/music-detail-score';

/**
 * 得分效率 (P2MusicDetail 10, hover texts P2MusicDetailEffPropHover): the
 * score coefficients, the SP skill windows' and the fever range's share of
 * the song, and the per-second score distribution, for the deck power and
 * skill lengths the reader enters. The power is kept in this browser.
 */
const props = defineProps<{
  difficulties: Record<MusicDifficulty, MusicDifficultyData>;
  /** Song length, seconds. */
  length: number;
  scoring: Record<MusicDifficulty, ChartScoring | null>;
}>();
const selected = defineModel<MusicDifficulty>('difficulty', {
  required: true,
});
const d = useMusicDetailText();
const number = new Intl.NumberFormat('en-US');
const fixed = (value: number, digits: number) => value.toFixed(digits);
const percent = (share: number, digits = 1) =>
  `${(share * 100).toFixed(digits)}%`;
const hundreds = (value: number) =>
  number.format(Math.round(value / 100) * 100);

// --- Inputs: total power (stored) and each SP skill's length ---
const storedPower = 'holodori-music-power';
const power = ref(DEFAULT_POWER);
const powerText = ref(number.format(DEFAULT_POWER));
onMounted(() => {
  try {
    const saved = parsePower(localStorage.getItem(storedPower) ?? '');
    if (saved) {
      power.value = saved;
      powerText.value = number.format(saved);
    }
  } catch {
    // Storage can be blocked; the default stays.
  }
});
function onPowerInput(event: Event) {
  const input = event.target as HTMLInputElement;
  // Digits only; the value is shown grouped when the field is left.
  const digits = input.value.replace(/\D/g, '').slice(0, 7);
  powerText.value = digits;
  input.value = digits;
  const value = parsePower(digits);
  if (value) power.value = value;
}
function onPowerBlur() {
  powerText.value = number.format(power.value);
  try {
    localStorage.setItem(storedPower, String(power.value));
  } catch {
    // The value lasts for this page only.
  }
}
const skillSeconds = ref<number[]>(
  Array.from({ length: 5 }, () => DEFAULT_SKILL_SECONDS),
);

// --- Figures per difficulty ---
const levels = computed(
  () =>
    Object.fromEntries(
      detailDifficulties.map((key) => [key, props.difficulties[key].level]),
    ) as Record<MusicDifficulty, number>,
);
/** The song's ‰, from any difficulty whose level is not 5. */
const permil = computed(() => {
  for (const key of detailDifficulties) {
    const data = props.difficulties[key];
    const coef = data.efficiency?.songCoefficient;
    if (coef !== undefined && data.level !== 5)
      return Math.round(((coef - 1) * 1000) / (data.level - 5));
  }
  return 0;
});
const columns = computed(() =>
  detailDifficulties.map((key) => {
    const data = props.difficulties[key];
    const scoring = props.scoring[key];
    const figures =
      scoring && data.efficiency
        ? chartEfficiency(
            scoring,
            {
              chart: data.chartCoefficient,
              song: data.efficiency.songCoefficient,
            },
            {
              length: props.length,
              power: power.value,
              skillSeconds: skillSeconds.value,
            },
          )
        : null;
    return { data, figures, key, level: data.level };
  }),
);
const current = computed(() =>
  columns.value.find((column) => column.key === selected.value)!,
);
/** The SP rows: their start and length from the selected chart, else any. */
const skillRows = computed(() =>
  [1, 2, 3, 4, 5].flatMap((index) => {
    const from =
      current.value.figures?.skills.find((skill) => skill.index === index) ??
      columns.value
        .map((column) =>
          column.figures?.skills.find((skill) => skill.index === index),
        )
        .find(Boolean);
    return from ? [{ index, seconds: from.seconds, start: from.start }] : [];
  }),
);
const feverRow = computed(
  () =>
    current.value.figures?.fever ??
    columns.value.map((column) => column.figures?.fever).find(Boolean) ??
    null,
);

// --- Hover texts ---
type Figures = NonNullable<(typeof columns.value)[number]['figures']>;
const classRows = (counts: ClassTally) => [
  { label: d('eff.classTap'), value: number.format(counts.t) },
  {
    label: d('eff.classFlick'),
    value: counts.f
      ? `${counts.f} → ${fixed(counts.f * 1.05, 2).replace(/0$/, '')}`
      : '0',
  },
  {
    label: d('eff.classRelay'),
    value: counts.r ? `${counts.r} → ${fixed(counts.r * 0.1, 1)}` : '0',
  },
];
function baseRows(figures: Figures, level: number) {
  return [
    { label: d('eff.factor'), value: '2.3' },
    { label: d('eff.totalPower'), value: number.format(power.value) },
    {
      label: d('eff.songCoef'),
      value: `1 + ${permil.value}‰ × (${level} − 5) = ${fixed(figures.songCoefficient, 3)}`,
    },
    { label: d('eff.chartCoef'), value: fixed(figures.chartCoefficient, 3) },
    {
      label: d('eff.result'),
      strong: 'result' as const,
      value: number.format(figures.base),
    },
  ];
}
function windowRows(counts: ClassTally, figures: Figures, share: number) {
  return [
    ...classRows(counts),
    {
      label: d('eff.windowWeighted'),
      strong: 'total' as const,
      value: fixed(counts.weighted, 1),
    },
    {
      label: d('eff.divideAll', { n: fixed(figures.total.weighted, 2) }),
      value: percent(share),
    },
  ];
}
const spName = (index: number) => `SP${index}`;

// --- Score distribution (the selected difficulty) ---
const WIDTH = 1100;
const distribution = computed(() => {
  const figures = current.value.figures;
  if (!figures) return null;
  const length = Math.max(1, props.length);
  const x = (ms: number) => (ms / 1000 / length) * WIDTH;
  const step = WIDTH / length;
  const top = Math.max(...figures.perSecond, 1);
  return {
    bars: figures.perSecond.map((value, second) => ({
      height: (value / top) * 40,
      x: second * step,
    })),
    charge: figures.feverCharge && {
      width: x(figures.feverCharge[1] - figures.feverCharge[0]),
      x: x(figures.feverCharge[0]),
    },
    fever: figures.fever && {
      share: figures.fever.share,
      width: x(figures.fever.end - figures.fever.start),
      x: x(figures.fever.start),
    },
    skills: figures.skills.map((skill) => ({
      index: skill.index,
      share: skill.share,
      width: x(skill.seconds * 1000),
      x: x(skill.start),
    })),
    step,
    ticks: Array.from(
      { length: Math.floor(length / 20) + 1 },
      (_, n) => n * 20,
    ).map((second) => ({
      label: formatSeconds(second * 1000),
      x: (second / length) * WIDTH,
    })),
  };
});
</script>

<template>
  <section class="eff" aria-labelledby="music-eff-title">
    <div class="eff__head">
      <h2 id="music-eff-title">{{ d('eff.title') }}</h2>
      <div class="eff__controls">
        <label class="eff__power">
          <span>{{ d('eff.power') }}</span>
          <input
            :value="powerText"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            :aria-label="d('eff.powerLabel')"
            @input="onPowerInput"
            @blur="onPowerBlur"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
          />
        </label>
        <span class="eff__rule" aria-hidden="true" />
        <span class="eff__skill-head">{{ d('eff.skillDuration') }}</span>
        <label v-for="n in 5" :key="n" class="eff__skill">
          <span>{{ spName(n) }}</span>
          <span class="eff__select"
            ><span class="eff__value"
              ><span
                v-for="s in SKILL_SECONDS"
                :key="s"
                :aria-hidden="s !== skillSeconds[n - 1] || undefined"
                :class="{ off: s !== skillSeconds[n - 1] }"
                >{{ d('eff.seconds', { n: s }) }}</span
              ></span
            ><ChevronDown :size="12" :stroke-width="2.4" aria-hidden="true" />
            <select
              v-model.number="skillSeconds[n - 1]"
              :aria-label="d('eff.skillSelect', { sp: spName(n) })"
            >
              <option v-for="s in SKILL_SECONDS" :key="s" :value="s">
                {{ d('eff.seconds', { n: s }) }}
              </option>
            </select></span
          >
        </label>
      </div>
    </div>
    <div class="eff__table-box">
      <table class="eff__table">
        <colgroup>
          <col class="eff__label-col" />
          <col v-for="difficulty in detailDifficulties" :key="difficulty" />
        </colgroup>
        <MusicDetailDiffHead
          :levels="levels"
          :selected="selected"
          @select="selected = $event"
        />
        <tbody>
          <tr>
            <th colspan="5" scope="rowgroup" class="eff__group">
              {{ d('eff.groupCoef') }}
            </th>
          </tr>
          <tr>
            <th scope="row">
              {{ d('eff.songCoef')
              }}<span class="eff__sub">{{
                d('eff.songCoefNote', { n: permil / 10 })
              }}</span>
            </th>
            <td
              v-for="column in columns"
              :key="column.key"
              :class="{ sel: column.key === selected }"
            >
              <MusicEffPopover
                v-if="column.figures"
                :title="d('eff.songCoefTitle', { level: column.level, permil })"
                :rows="[
                  {
                    label: d('eff.songCoef'),
                    strong: 'result',
                    value: `×${fixed(column.figures.songCoefficient, 3)}`,
                  },
                ]"
                :note="d('eff.songCoefFoot')"
                ><template #trigger
                  ><b class="eff__v"
                    >×{{ fixed(column.figures.songCoefficient, 3) }}</b
                  ></template
                ></MusicEffPopover
              >
              <span v-else class="eff__none">—</span>
            </td>
          </tr>
          <tr>
            <th scope="row">{{ d('eff.chartCoef') }}</th>
            <td
              v-for="column in columns"
              :key="column.key"
              :class="{ sel: column.key === selected }"
            >
              <MusicEffPopover
                :title="
                  d('eff.chartCoefTitle', {
                    raw: Math.round(column.data.chartCoefficient * 10000),
                  })
                "
                :rows="[
                  {
                    label: d('eff.chartCoef'),
                    strong: 'result',
                    value: `×${fixed(column.data.chartCoefficient, 3)}`,
                  },
                ]"
                :note="
                  d('eff.chartCoefFoot', {
                    raw: Math.round(column.data.chartCoefficient * 10000),
                  })
                "
                ><template #trigger
                  ><b class="eff__v"
                    >×{{ fixed(column.data.chartCoefficient, 3) }}</b
                  ></template
                ></MusicEffPopover
              >
            </td>
          </tr>
          <tr>
            <th scope="row">
              {{ d('eff.base')
              }}<span class="eff__sub">{{ d('eff.baseNote') }}</span>
            </th>
            <td
              v-for="column in columns"
              :key="column.key"
              :class="{ sel: column.key === selected }"
            >
              <MusicEffPopover
                v-if="column.figures"
                :title="d('eff.baseTitle')"
                :rows="baseRows(column.figures, column.level)"
                :note="d('eff.baseFoot')"
                ><template #trigger
                  ><b class="eff__v">{{
                    number.format(column.figures.base)
                  }}</b></template
                ></MusicEffPopover
              >
              <span v-else class="eff__none">—</span>
            </td>
          </tr>
          <tr>
            <th scope="row">
              {{ d('eff.combo')
              }}<span class="eff__sub">{{ d('eff.comboNote') }}</span>
            </th>
            <td
              v-for="column in columns"
              :key="column.key"
              :class="{ sel: column.key === selected }"
            >
              <MusicEffPopover
                v-if="column.figures"
                :title="d('eff.comboTitle')"
                :rows="[]"
                :note="d('eff.comboFoot')"
                ><template #trigger
                  ><b class="eff__v"
                    >+{{ percent(column.figures.comboBonus, 2) }}</b
                  ></template
                >
                <div class="eff__combo">
                  <span class="eff__combo-h">{{ d('eff.comboCol') }}</span>
                  <span class="eff__combo-h eff__r">{{
                    d('eff.comboBonusCol')
                  }}</span>
                  <span class="eff__combo-h eff__r">{{
                    d('eff.comboShareCol')
                  }}</span>
                  <span class="eff__combo-h eff__r">{{
                    d('eff.comboContribCol')
                  }}</span>
                  <template
                    v-for="segment in column.figures.combos"
                    :key="segment.from"
                  >
                    <span>{{ segment.from }}–{{ segment.to }}</span>
                    <span class="eff__r"
                      >+{{ Math.round(segment.bonus * 100) }}%</span
                    >
                    <span class="eff__r">{{ percent(segment.share) }}</span>
                    <span class="eff__r"
                      >+{{ percent(segment.contribution, 2) }}</span
                    >
                  </template>
                  <span class="eff__combo-t">{{ d('eff.total') }}</span>
                  <span class="eff__combo-t" />
                  <span class="eff__combo-t eff__r">100%</span>
                  <span class="eff__combo-t eff__r"
                    >+{{ percent(column.figures.comboBonus, 2) }}</span
                  >
                </div>
              </MusicEffPopover>
              <span v-else class="eff__none">—</span>
            </td>
          </tr>
          <tr>
            <th colspan="5" scope="rowgroup" class="eff__group">
              {{ d('eff.groupSkill')
              }}<span class="eff__group-note">{{
                d('eff.groupSkillNote')
              }}</span>
            </th>
          </tr>
          <tr v-for="row in skillRows" :key="row.index">
            <th scope="row">
              {{ spName(row.index)
              }}<span class="eff__sub">{{
                d('eff.skillRow', {
                  n: row.seconds,
                  start: formatTenths(row.start),
                })
              }}</span>
            </th>
            <td
              v-for="column in columns"
              :key="column.key"
              :class="{ sel: column.key === selected }"
            >
              <template
                v-for="skill in column.figures?.skills.filter(
                  (item) => item.index === row.index,
                ) ?? []"
                :key="skill.index"
              >
                <MusicEffPopover
                  :title="
                    d('eff.skillTitle', {
                      n: skill.seconds,
                      sp: spName(skill.index),
                      start: formatTenths(skill.start),
                    })
                  "
                  :rows="windowRows(skill.counts, column.figures!, skill.share)"
                  :note="
                    d('eff.skillFoot', {
                      base: number.format(column.figures!.base),
                      score: hundreds(skill.base),
                      share: percent(skill.share),
                    })
                  "
                  ><template #trigger
                    ><span class="eff__v eff__plain">{{
                      percent(skill.share)
                    }}</span></template
                  ></MusicEffPopover
                >
              </template>
              <span
                v-if="
                  !column.figures?.skills.some(
                    (item) => item.index === row.index,
                  )
                "
                class="eff__none"
                >—</span
              >
            </td>
          </tr>
          <tr>
            <th scope="row">{{ d('eff.total') }}</th>
            <td
              v-for="column in columns"
              :key="column.key"
              :class="{ sel: column.key === selected }"
            >
              <MusicEffPopover
                v-if="column.figures"
                :title="d('eff.groupSkill')"
                :rows="[
                  ...column.figures.skills.map((skill) => ({
                    label: spName(skill.index),
                    value: percent(skill.share),
                  })),
                  {
                    label: d('eff.total'),
                    strong: 'total',
                    value: percent(column.figures.skillShare),
                  },
                ]"
                :note="d('eff.groupSkillNote')"
                ><template #trigger
                  ><b class="eff__v">{{
                    percent(column.figures.skillShare)
                  }}</b></template
                ></MusicEffPopover
              >
              <span v-else class="eff__none">—</span>
            </td>
          </tr>
          <template v-if="feverRow">
            <tr>
              <th colspan="5" scope="rowgroup" class="eff__group">
                {{ d('eff.groupMulti')
                }}<span class="eff__group-note">{{
                  d('eff.groupMultiNote')
                }}</span>
              </th>
            </tr>
            <tr>
              <th scope="row">
                {{ d('eff.fever')
                }}<span class="eff__sub"
                  >{{ formatSeconds(feverRow.start) }}–{{
                    formatSeconds(feverRow.end)
                  }}</span
                >
              </th>
              <td
                v-for="column in columns"
                :key="column.key"
                :class="{ sel: column.key === selected }"
              >
                <MusicEffPopover
                  v-if="column.figures?.fever"
                  :title="
                    d('eff.feverTitle', {
                      from: formatTenths(column.figures.fever.start),
                      to: formatTenths(column.figures.fever.end),
                    })
                  "
                  :rows="
                    windowRows(
                      column.figures.fever.counts,
                      column.figures,
                      column.figures.fever.share,
                    )
                  "
                  :note="
                    d('eff.feverFoot', {
                      half: percent(column.figures.fever.share / 2),
                      power: number.format(power),
                      score: hundreds(column.figures.fever.extra),
                      share: percent(column.figures.fever.share),
                    })
                  "
                  ><template #trigger
                    ><b class="eff__v">{{
                      percent(column.figures.fever.share)
                    }}</b></template
                  ></MusicEffPopover
                >
                <span v-else class="eff__none">—</span>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <div v-if="distribution" class="eff__dist">
      <div class="eff__dist-head">
        <b>{{ d('eff.dist') }}</b>
        <span class="eff__dist-pill" :style="difficultyChip(selected)"
          ><span>{{ selected.toUpperCase() }}</span
          ><span class="eff__dist-level">{{ current.level }}</span></span
        >
        <span class="eff__dist-note">{{ d('eff.distNote') }}</span>
      </div>
      <div class="eff__dist-scroll">
        <div class="eff__dist-box">
          <svg
            :viewBox="`0 0 ${WIDTH} 110`"
            width="100%"
            role="img"
            :aria-label="
              d('eff.distLabel', { difficulty: selected.toUpperCase() })
            "
          >
            <line x1="0" y1="60" :x2="WIDTH" y2="60" class="eff__axis" />
            <rect
              v-for="bar in distribution.bars"
              :key="bar.x"
              :x="bar.x"
              :y="60 - bar.height"
              :width="Math.max(1, distribution.step - 1)"
              :height="bar.height"
              rx="1"
              :fill="`var(--diff-${selected})`"
            />
            <g v-for="skill in distribution.skills" :key="skill.index">
              <!-- fixed-colour: the game's skill, fever and charge colours. -->
              <rect
                :x="skill.x"
                y="0"
                :width="skill.width"
                height="60"
                fill="#4fd8d0"
                fill-opacity=".18"
              />
              <line
                :x1="skill.x"
                y1="0"
                :x2="skill.x"
                y2="60"
                stroke="#2bb5ad"
                stroke-width="1.5"
              />
              <text
                :x="skill.x + 4"
                y="12"
                font-size="11"
                font-weight="700"
                class="eff__sp-text"
              >
                {{ spName(skill.index) }} {{ percent(skill.share) }}
              </text>
            </g>
            <g v-if="distribution.charge">
              <!-- fixed-colour: the game's skill, fever and charge colours. -->
              <rect
                :x="distribution.charge.x"
                y="66"
                :width="distribution.charge.width"
                height="6"
                rx="3"
                fill="#ffb347"
              />
              <text
                :x="distribution.charge.x"
                y="86"
                font-size="11"
                class="eff__charge-text"
              >
                {{ d('eff.feverCharge') }}
              </text>
            </g>
            <g v-if="distribution.fever">
              <!-- fixed-colour: the game's skill, fever and charge colours. -->
              <rect
                :x="distribution.fever.x"
                y="66"
                :width="distribution.fever.width"
                height="6"
                rx="3"
                fill="#e879f9"
              />
              <text
                :x="distribution.fever.x"
                y="86"
                font-size="11"
                class="eff__fever-text"
              >
                {{
                  d('eff.feverMark', {
                    share: percent(distribution.fever.share),
                  })
                }}
              </text>
            </g>
            <g v-for="(tick, n) in distribution.ticks" :key="tick.x">
              <line
                :x1="tick.x"
                y1="60"
                :x2="tick.x"
                y2="64"
                class="eff__tick"
              />
              <text
                :x="tick.x"
                y="104"
                font-size="11"
                class="eff__tick-text"
                :text-anchor="n === 0 ? 'start' : 'middle'"
              >
                {{ tick.label }}
              </text>
            </g>
          </svg>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.eff {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.eff__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.eff__head h2 {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
}
.eff__controls {
  display: flex;
  align-items: center;
  gap: 8px 14px;
  flex-wrap: wrap;
}
.eff__power {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-muted);
}
.eff__power input {
  width: 112px;
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid color-mix(in srgb, var(--border-control) 45%, var(--border));
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.eff__power input:focus-visible,
.eff__select:focus-within {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}
.eff__rule {
  width: 1px;
  height: 20px;
  background: var(--border);
}
.eff__skill-head {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-muted);
}
.eff__skill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--text-muted);
}
.eff__select {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  padding: 0 8px 0 10px;
  border: 1px solid color-mix(in srgb, var(--border-control) 45%, var(--border));
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
/* Every choice sits in one grid cell, so the box keeps the widest one's
   width and the row doesn't move when the value changes. */
.eff__value {
  display: inline-grid;
  justify-items: end;
}
.eff__value > span {
  grid-area: 1 / 1;
}
.eff__value > .off {
  visibility: hidden;
}
.eff__select select {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.eff__table-box {
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
}
/* No overflow clip, so the hover notes can leave the box: the corner
   cells take the box's rounding instead. */
.eff__table-box :deep(thead tr:first-child > :first-child) {
  border-top-left-radius: 13px;
}
.eff__table-box :deep(thead tr:first-child > :last-child) {
  border-top-right-radius: 13px;
}
.eff__table tbody tr:last-child > :first-child {
  border-bottom-left-radius: 13px;
}
.eff__table tbody tr:last-child > :last-child {
  border-bottom-right-radius: 13px;
}
.eff__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  color: var(--text);
}
.eff__label-col {
  width: 220px;
}
.eff__table-box :deep(.sel) {
  background: color-mix(in srgb, var(--diff-expert) 11%, var(--surface));
}
tbody th {
  padding: 10px 12px;
  border-top: 1px solid var(--border);
  text-align: left;
  font-weight: 500;
  color: var(--text-muted);
  white-space: nowrap;
}
tbody th.eff__group {
  vertical-align: middle;
  font-size: 13px;
  font-weight: 700;
  line-height: 18px;
  letter-spacing: 0.02em;
  background: color-mix(in srgb, var(--surface) 55%, var(--surface-sunken));
  white-space: normal;
}
.eff__group-note {
  margin-left: 8px;
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--text-faint);
}
.eff__sub {
  margin-left: 6px;
  font-size: 11px;
  font-weight: 400;
  color: var(--text-faint);
}
td {
  padding: 10px 8px;
  border-top: 1px solid var(--border);
  text-align: center;
  font-variant-numeric: tabular-nums;
}
/* The whole cell opens the note: the padding moves onto the trigger,
   which fills the cell's height too (the 1px height lets 100% resolve). */
td:has(> .eff-pop) {
  height: 1px;
  padding: 0;
}
td > .eff-pop {
  height: 100%;
}
td > .eff-pop > :deep(.eff-pop__trigger) {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 100%;
  padding: 10px 8px;
}
td b {
  font-size: 16px;
}
.eff__plain {
  font-size: 14px;
}
.eff__v {
  cursor: help;
}
@media (hover: hover) {
  td:hover .eff__v {
    /* fixed-colour: the same neutral in light and dark, as designed (P2MusicDetail). */
    text-decoration: underline dotted #b5abac;
    text-underline-offset: 3px;
  }
}
:focus-visible > .eff__v {
  /* fixed-colour: the same neutral in light and dark, as designed (P2MusicDetail). */
  text-decoration: underline dotted #b5abac;
  text-underline-offset: 3px;
}
.eff__none {
  color: var(--text-muted);
}
.eff__combo {
  display: grid;
  grid-template-columns: auto repeat(3, auto);
  gap: 2px 0;
  margin: 2px 0;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.eff__combo > span {
  color: var(--text);
}
.eff__combo > span:nth-child(4n + 1) {
  color: var(--text-muted);
}
.eff__combo-h {
  padding-bottom: 2px;
  border-bottom: 1px solid var(--border);
  font-size: 12px;
}
.eff__combo > .eff__combo-h {
  color: var(--text-faint);
}
.eff__combo > .eff__combo-t {
  margin-top: 2px;
  padding-top: 4px;
  border-top: 1px solid var(--border);
  color: var(--text);
  font-weight: 700;
}
.eff__r {
  padding-left: 16px;
  text-align: right;
}
.eff__dist {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
}
.eff__dist-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.eff__dist-head b {
  font-size: 15px;
}
.eff__dist-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px;
  border-radius: 7px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
}
.eff__dist-level {
  font-size: 14px;
  letter-spacing: 0;
}
.eff__dist-note {
  font-size: 13px;
  color: var(--text-muted);
}
.eff__dist-scroll {
  overflow-x: auto;
}
.eff__dist-box {
  width: 100%;
  min-width: 720px;
}
.eff__dist-box svg {
  display: block;
  overflow: visible;
}
.eff__axis {
  stroke: var(--border);
}
.eff__tick {
  stroke: color-mix(in srgb, var(--border-control) 45%, var(--border));
}
.eff__tick-text {
  fill: var(--text-faint);
}
.eff__sp-text {
  /* fixed-colour: the game's skill, fever and charge colours. */
  fill: #1f8f89;
}
.eff__charge-text {
  /* fixed-colour: the game's skill, fever and charge colours. */
  fill: #9a5b00;
}
.eff__fever-text {
  /* fixed-colour: the game's skill, fever and charge colours. */
  fill: #a21caf;
}
html[data-theme$='dark'] .eff__sp-text {
  /* fixed-colour: the game's skill, fever and charge colours. */
  fill: #4fd8d0;
}
html[data-theme$='dark'] .eff__charge-text {
  /* fixed-colour: the game's skill, fever and charge colours. */
  fill: #ffb347;
}
html[data-theme$='dark'] .eff__fever-text {
  /* fixed-colour: the game's skill, fever and charge colours. */
  fill: #f0a6fb;
}
@media (max-width: 640px) {
  .eff__controls {
    gap: 8px 10px;
  }
  .eff__table {
    table-layout: fixed;
  }
  .eff__label-col {
    width: 76px;
  }
  tbody th {
    padding-left: 4px;
    padding-right: 4px;
    font-size: 13px;
    white-space: normal;
  }
  td,
  td > .eff-pop > :deep(.eff-pop__trigger) {
    padding-left: 4px;
    padding-right: 4px;
  }
  td b,
  td .eff__plain {
    font-size: 13px;
  }
  .eff__sub {
    display: none;
  }
}
</style>
