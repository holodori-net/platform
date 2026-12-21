<script setup lang="ts">
import {
  chartColors,
  type ChartShow,
  type ChartToggle,
  chartToggleGroups,
} from '~/utils/chart-layout';

/**
 * The display toggles above the chart preview (P2MusicDetail 7): each is
 * also the legend entry of what it shows. A toggle that is off is dashed,
 * faded and struck through. Only toggles this chart uses are listed.
 */
const show = defineModel<ChartShow>({ required: true });
/**
 * What this chart has (chartPresence): a toggle for something the chart
 * never uses is left out, and so is a group left empty. Null while loading
 * keeps every toggle.
 */
const props = defineProps<{ present: ChartShow | null }>();
const tc = useChartText();

const groups = computed(() =>
  (
    Object.entries(chartToggleGroups) as [
      keyof typeof chartToggleGroups,
      readonly ChartToggle[],
    ][]
  )
    .map(
      ([group, keys]) =>
        [group, keys.filter((key) => props.present?.[key] ?? true)] as const,
    )
    .filter(([, keys]) => keys.length > 0),
);
const titled: Partial<Record<ChartToggle, Parameters<typeof tc>[0]>> = {
  almostStop: 'toggle.almostStopTitle',
  ghost: 'toggle.ghostTitle',
  signature: 'toggle.signatureTitle',
  skill: 'toggle.skillTitle',
  speed: 'toggle.speedTitle',
  stop: 'toggle.stopTitle',
};
const title = (key: ChartToggle) => {
  const extra = titled[key];
  return extra ? tc(extra) : tc(`toggle.${key}`);
};
const swatch: Record<ChartToggle, string> = {
  almostStop: 'block',
  bpm: 'line',
  fever: 'strip',
  feverCharge: 'strip',
  flick: 'note',
  ghost: 'ghost',
  gold: 'note',
  hold: 'note',
  signature: 'signature',
  skill: 'line',
  speed: 'speed',
  stop: 'block',
  tap: 'note',
};
const color: Record<ChartToggle, string> = {
  almostStop: `${chartColors.speed}21`,
  bpm: chartColors.bpm,
  fever: chartColors.fever,
  feverCharge: chartColors.feverCharge,
  flick: chartColors.flick,
  /* fixed-colour: chart colours, drawn as on the chart's dark stage. */
  ghost: '#ff95c8',
  gold: chartColors.gold,
  hold: chartColors.hold,
  signature: chartColors.signature,
  skill: chartColors.skill,
  speed: chartColors.speed,
  stop: `${chartColors.speed}47`,
  tap: chartColors.tap,
};
const anyOff = computed(() =>
  groups.value.some(([, keys]) => keys.some((key) => !show.value[key])),
);
const flip = (key: ChartToggle) => {
  show.value = { ...show.value, [key]: !show.value[key] };
};
const all = () => {
  show.value = Object.fromEntries(
    Object.keys(show.value).map((key) => [key, true]),
  ) as ChartShow;
};
</script>

<template>
  <div class="chart-toggles">
    <div class="chart-toggles__groups">
      <div
        v-for="[group, keys] in groups"
        :key="group"
        role="group"
        :aria-label="tc(`group.${group}`)"
        class="chart-toggles__group"
      >
        <span class="chart-toggles__label">{{ tc(`group.${group}`) }}</span>
        <button
          v-for="key in keys"
          :key="key"
          type="button"
          class="chart-toggle"
          :class="{ 'is-off': !show[key] }"
          :aria-pressed="show[key]"
          :title="title(key)"
          @click="flip(key)"
        >
          <span
            class="chart-toggle__swatch"
            :class="`is-${swatch[key]}`"
            :style="{ '--c': color[key] }"
            aria-hidden="true"
            ><template v-if="key === 'signature'">2/4</template
            ><span v-else-if="key === 'speed'"></span
          ></span>
          <span class="chart-toggle__text">{{ tc(`toggle.${key}`) }}</span>
        </button>
      </div>
    </div>
    <div class="chart-toggles__side">
      <slot />
      <button
        v-if="anyOff"
        type="button"
        class="chart-toggles__all"
        @click="all"
      >
        {{ tc('show.all') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.chart-toggles {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
}
.chart-toggles__groups {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.chart-toggles__group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.chart-toggles__label {
  flex: none;
  width: 36px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}
.chart-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.chart-toggle.is-off {
  border-style: dashed;
  color: var(--text-muted);
}
.chart-toggle.is-off .chart-toggle__text {
  text-decoration: line-through;
}
.chart-toggle.is-off .chart-toggle__swatch {
  opacity: 0.35;
}
@media (hover: hover) {
  .chart-toggle:hover {
    border-color: var(--border-control);
  }
}
.chart-toggle:focus-visible,
.chart-toggles__all:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.chart-toggle__swatch {
  flex: none;
}
.chart-toggle__swatch.is-note {
  width: 18px;
  height: 3px;
  border-radius: 1px;
  background: var(--c);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 0 0 1px #0000001f;
}
.chart-toggle__swatch.is-line {
  width: 18px;
  height: 0;
  border-top: 2px solid var(--c);
}
.chart-toggle__swatch.is-strip {
  width: 4px;
  height: 14px;
  background: var(--c);
}
.chart-toggle__swatch.is-block {
  width: 18px;
  height: 10px;
  background: var(--c);
}
.chart-toggle__swatch.is-ghost {
  width: 18px;
  height: 10px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--c) 20%, transparent);
  outline: 1px solid color-mix(in srgb, var(--c) 50%, transparent);
}
.chart-toggle__swatch.is-signature {
  padding: 0 3px;
  border-radius: 3px;
  background: var(--c);
  font-size: 10px;
  line-height: 13px;
  font-weight: 700;
  /* fixed-colour: chart colours, drawn as on the chart's dark stage. */
  color: #1f1a1c;
}
.chart-toggle__swatch.is-speed {
  display: inline-flex;
  width: 16px;
  height: 14px;
  border-radius: 3px;
  /* fixed-colour: chart colours, drawn as on the chart's dark stage. */
  background: #1f1a1c;
}
.chart-toggle__swatch.is-speed span {
  width: 8px;
  background: var(--c);
}
.chart-toggles__side {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.chart-toggles__all {
  padding: 4px 2px;
  border: 0;
  background: none;
  color: var(--text-brand);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
@media (max-width: 640px) {
  .chart-toggles {
    flex-direction: column-reverse;
    align-items: stretch;
  }
  .chart-toggles__side {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }
}
</style>
