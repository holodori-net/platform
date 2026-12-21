<script setup lang="ts">
import type { CardDetail, SkillKind } from '@holodori/og/card-detail';

import { bloomStages } from '@holodori/og/card-detail';

/**
 * Level and bloom controls of a card, with the stats they give. The level
 * decides the limit break; the bloom stage decides skill levels and bonuses.
 * Without the card's growth it is the page's skeleton (P1LoadingDetail): the
 * same boxes and labels, with bars where the numbers go.
 */
const props = defineProps<{
  growth?: CardDetail['growth'];
  /** The limit break the chosen level needs. */
  limitBreak?: number;
  maxBloom?: number;
  maxLevel?: number;
  stats?: Record<'performance' | 'sense' | 'technique', number>;
  total?: number;
}>();
const level = defineModel<number>('level', { required: true });
const bloom = defineModel<number>('bloom', { required: true });
const { t } = useSite();
const d = useCardDetailText();
const sliderId = useId();

const stages = computed(() =>
  props.growth ? bloomStages(props.growth.potentials) : [],
);
const skillNames: Record<SkillKind, () => string> = {
  active: () => d('skill.active'),
  connect: () => d('connect.title'),
  passive: () => d('skill.passive'),
  special: () => d('skill.special'),
};
const describe = (stage: (typeof stages.value)[number]) =>
  stage.effects
    .map((effect) =>
      effect.kind === 'skill'
        ? d('bloom.skillUp', {
            level: effect.level,
            skill: skillNames[effect.skill](),
          })
        : d('bloom.statUp', { n: effect.percent }),
    )
    .join(' · ');
const currentStage = computed(() =>
  stages.value.find((stage) => stage.stage === bloom.value),
);
const breaks = computed(() =>
  [...(props.growth?.levelLimits ?? [])].sort(
    (a, b) => a.limitBreakCount - b.limitBreakCount,
  ),
);
// The game's stat colours, in either theme (P1Detail).
const bars = [
  /* fixed-colour: the game's stat colours and white marks on them. */
  { color: '#ff3bc8', key: 'performance' },
  { color: '#3b89ff', key: 'technique' },
  { color: '#ffac1c', key: 'sense' },
] as const;
const highest = computed(() =>
  props.stats
    ? Math.max(
        props.stats.performance,
        props.stats.technique,
        props.stats.sense,
      )
    : 1,
);
/** The stages a card has in the skeleton: most cards bloom five times. */
const skeletonStages = 6;
const format = (value: number) => value.toLocaleString('en-US');
</script>

<template>
  <div v-if="!growth || !stats || total === undefined" class="card-growth">
    <div class="card-growth__controls">
      <div class="card-growth__row">
        <span class="card-growth__label">{{ d('level.label') }}</span>
        <input
          type="range"
          min="0"
          max="1"
          value="1"
          disabled
          class="card-growth__slider"
        />
        <b class="card-growth__level"
          >&#8203;<i class="sk card-growth__sk" style="width: 48px"
        /></b>
      </div>
      <div class="card-growth__row">
        <span class="card-growth__label">{{ d('bloom.label') }}</span>
        <BloomStages
          :max="skeletonStages - 1"
          disabled
          class="card-growth__stages"
        />
        <p class="card-growth__now">
          &#8203;<i class="sk card-growth__sk" style="width: min(260px, 70%)" />
        </p>
      </div>
      <div class="card-growth__details">
        <span class="card-growth__summary">{{ d('bloom.details') }}</span>
      </div>
    </div>
    <div class="card-growth__stats">
      <div class="card-growth__bars">
        <template v-for="bar in bars" :key="bar.key">
          <span class="card-growth__stat"
            ><span
              class="card-growth__stat-badge"
              :style="{ background: bar.color }"
              ><StatIcon named :stat="bar.key" /></span
            >{{ t(`stat.${bar.key}`) }}</span
          >
          <span class="card-growth__bar" />
          <b>&#8203;<i class="sk card-growth__sk" style="width: 56px" /></b>
        </template>
      </div>
      <div class="card-growth__total">
        <span
          >&#8203;<i
            class="sk card-growth__sk"
            style="width: 200px; max-width: 50vw"
        /></span>
        <b>&#8203;<i class="sk card-growth__sk" style="width: 72px" /></b>
      </div>
    </div>
  </div>
  <div v-else class="card-growth">
    <div class="card-growth__controls">
      <div class="card-growth__row">
        <label :for="sliderId" class="card-growth__label">{{
          d('level.label')
        }}</label>
        <input
          :id="sliderId"
          v-model.number="level"
          type="range"
          min="1"
          :max="maxLevel"
          class="card-growth__slider"
        />
        <b class="card-growth__level">Lv.{{ level }}</b>
      </div>
      <div class="card-growth__row">
        <span class="card-growth__label">{{ d('bloom.label') }}</span>
        <BloomStages
          v-model="bloom"
          :max="maxBloom ?? 0"
          :label="d('bloom.stages')"
          class="card-growth__stages"
        />
        <p class="card-growth__now" aria-live="polite">
          <template v-if="currentStage"
            ><b>{{ d('bloom.now', { n: bloom }) }}</b
            >：{{ describe(currentStage) }}</template
          >
          <template v-else>{{ d('bloom.none') }}</template>
        </p>
      </div>
      <details class="card-growth__details">
        <summary>{{ d('bloom.details') }}</summary>
        <div class="card-growth__lists">
          <ul>
            <li
              v-for="stage in stages"
              :key="stage.stage"
              :class="{ 'card-growth__at': stage.stage === bloom }"
            >
              <span>{{ d('bloom.stage', { n: stage.stage }) }}</span>
              <span>{{ describe(stage) }}</span>
            </li>
          </ul>
          <ul>
            <li
              v-for="row in breaks"
              :key="row.limitBreakCount"
              :class="{ 'card-growth__at': row.limitBreakCount === limitBreak }"
            >
              <span>{{ d('level.break', { n: row.limitBreakCount }) }}</span>
              <span>Lv.{{ row.levelLimit }}</span>
            </li>
          </ul>
        </div>
      </details>
    </div>
    <div class="card-growth__stats">
      <div class="card-growth__bars">
        <template v-for="bar in bars" :key="bar.key">
          <span class="card-growth__stat"
            ><span
              class="card-growth__stat-badge"
              :style="{ background: bar.color }"
              ><StatIcon named :stat="bar.key" /></span
            >{{ t(`stat.${bar.key}`) }}</span
          >
          <span class="card-growth__bar" aria-hidden="true"
            ><span
              :style="{
                background: bar.color,
                width: `${(stats[bar.key] / highest) * 100}%`,
              }"
          /></span>
          <b>{{ format(stats[bar.key]) }}</b>
        </template>
      </div>
      <div class="card-growth__total">
        <span>{{ d('total.label', { bloom, level }) }}</span>
        <b>{{ format(total) }}</b>
      </div>
    </div>
  </div>
</template>

<style scoped>
.card-growth {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.card-growth__controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 12px;
  background: var(--surface-raised);
}
.card-growth__row {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  flex-wrap: wrap;
}
.card-growth__label {
  min-width: 2em;
  font-size: 14px;
  font-weight: 700;
}
.card-growth__slider {
  flex: 1 1 200px;
  min-width: 0;
  height: 24px;
  margin: 0;
  accent-color: var(--action);
  cursor: pointer;
}
.card-growth__level {
  min-width: 56px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
/* The bloom stages take the rest of the row, at least 240px; the line on
   the current stage goes below them. On the raised panel the chosen stage
   sits on surface, raised one step further in dark mode. */
.card-growth__stages {
  flex: 1 1 240px;
}
html[data-theme$='dark'] .card-growth__stages {
  --bloom-chosen: var(--surface-raised);
}
.card-growth__details summary:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 8px;
}
.card-growth__now {
  flex-basis: 100%;
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--text);
}
.card-growth__now b,
.card-growth__at {
  color: var(--text-brand);
}
.card-growth__details {
  font-size: 13px;
}
.card-growth__details summary,
.card-growth__summary {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  width: fit-content;
  color: var(--text-brand);
  font-weight: 700;
  cursor: pointer;
  list-style: none;
}
.card-growth__details summary::-webkit-details-marker {
  display: none;
}
.card-growth__details summary::before,
.card-growth__summary::before {
  content: '';
  width: 6px;
  height: 6px;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(-45deg);
  transition: transform 0.15s;
}
.card-growth__details[open] summary::before {
  transform: rotate(45deg);
}
@media (hover: hover) {
  .card-growth__details summary:hover {
    text-decoration: underline;
  }
}
.card-growth__lists {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 6px 0 2px;
}
/* One grid per list, so the first column fits the longest label. */
.card-growth__lists ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(64px, max-content) minmax(0, 1fr);
  column-gap: 10px;
  font-size: 13px;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}
.card-growth__lists li {
  display: contents;
}
.card-growth__at {
  font-weight: 700;
}
.card-growth__stats {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.card-growth__bars {
  display: grid;
  grid-template-columns:
    minmax(64px, max-content) minmax(0, 1fr)
    minmax(72px, max-content);
  align-items: center;
  gap: 12px;
}
.card-growth__stat {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: var(--text-muted);
}
/* The stat's white icon on a white-rimmed circle in its colour. */
.card-growth__stat-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  /* fixed-colour: the game's stat colours and white marks on them. */
  border: 2px solid #fff;
  border-radius: 999px;
  color: #fff;
}
.card-growth__stat-badge :deep(.stat-icon) {
  width: 10px;
  height: 10px;
}
.card-growth__bar {
  height: 10px;
  border-radius: 99px;
  background: var(--surface-sunken);
  overflow: hidden;
}
.card-growth__bar span {
  display: block;
  height: 100%;
  border-radius: 99px;
  transition: width 0.15s;
}
.card-growth__bars b {
  text-align: right;
  font-size: 17px;
  font-variant-numeric: tabular-nums;
}
.card-growth__total {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.card-growth__total span {
  color: var(--text-muted);
}
.card-growth__total b {
  font-size: 22px;
  font-variant-numeric: tabular-nums;
}
/* A bar where a number goes, on the line of the text it stands for. */
.card-growth__sk {
  display: inline-block;
  height: 0.85em;
  vertical-align: -0.05em;
}
@media (max-width: 640px) {
  .card-growth__stages button {
    height: 40px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .card-growth__bar span,
  .card-growth__details summary::before,
  .card-growth__summary::before {
    transition: none;
  }
}
</style>
