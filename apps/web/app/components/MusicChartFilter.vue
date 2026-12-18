<script setup lang="ts">
import { Minus, Plus } from '@lucide/vue';

import { type ChartKey, chartKeys } from '~/utils/music-list';

/**
 * The 譜面 filter (P2MusicFilters 9): tempo and scroll speed changes, and
 * a main BPM range set by a two-thumb slider over the songs' BPM
 * histogram (10 BPM a bar, a hovered bar names its range and count) or by
 * two number fields with −/+ steppers; a held stepper repeats.
 */
const props = defineProps<{
  /** Songs per 10 BPM, keyed by the bin's start, given the other filters. */
  bins: ReadonlyMap<number, number>;
  bounds: [number, number];
  chart: ChartKey[];
  counts: ReadonlyMap<ChartKey, number>;
  matched: number;
  value: [number, number] | null;
}>();
const emit = defineEmits<{
  bpm: [value: [number, number] | null];
  clear: [];
  /** The BPM range the slider shows before it is set; null after. */
  preview: [value: null | { range: [number, number] | null }];
  toggle: [key: ChartKey];
}>();
const list = useMusicListText();
const color = 'var(--text-brand)';

const first = computed(() => Math.floor(props.bounds[0] / 10) * 10);
const last = computed(() => Math.floor(props.bounds[1] / 10) * 10);
const bars = computed(() => {
  const result = [];
  for (let from = first.value; from <= last.value; from += 10) {
    const count = props.bins.get(from) ?? 0;
    result.push({
      count,
      from,
      label: list('filter.bpmBar', { from, n: count, to: from + 9 }),
      to: from + 9,
    });
  }
  return result;
});
const ticks = computed(() => {
  const marks = [];
  for (let value = 100; value <= props.bounds[1]; value += 50)
    if (value >= props.bounds[0]) marks.push(value);
  return marks;
});
/** The range the slider shows before it is set, shown in the fields. */
const dragged = ref<null | { range: [number, number] | null }>(null);
function preview(value: null | { range: [number, number] | null }) {
  dragged.value = value;
  emit('preview', value);
}
const range = computed<[number, number]>(
  () => (dragged.value ? dragged.value.range : props.value) ?? props.bounds,
);
const active = computed(() => props.chart.length > 0 || props.value !== null);

function setBpm(next: [number, number]) {
  const [min, max] = props.bounds;
  const low = Math.max(min, Math.min(next[0], max));
  const high = Math.max(low, Math.min(next[1], max));
  emit('bpm', low <= min && high >= max ? null : [low, high]);
}
function typed(index: 0 | 1, event: Event) {
  const input = event.target as HTMLInputElement;
  const value = Math.round(Number(input.value));
  if (!Number.isFinite(value) || input.value === '') {
    input.value = String(range.value[index]);
    return;
  }
  const next: [number, number] = [...range.value];
  next[index] = value;
  if (index === 0) next[0] = Math.min(next[0], next[1]);
  else next[1] = Math.max(next[0], next[1]);
  setBpm(next);
  input.value = String(next[index]);
}
function nudge(index: 0 | 1, by: number) {
  const next: [number, number] = [...range.value];
  next[index] += by;
  if (index === 0) next[0] = Math.min(next[0], next[1]);
  else next[1] = Math.max(next[0], next[1]);
  setBpm(next);
}
// A held stepper repeats after a pause, faster as it goes on.
let repeat: ReturnType<typeof setTimeout> | undefined;
function hold(index: 0 | 1, by: number, event: PointerEvent) {
  if (event.button !== 0) return;
  nudge(index, by);
  let delay = 400;
  const again = () => {
    nudge(index, by);
    delay = Math.max(50, delay * 0.8);
    repeat = setTimeout(again, delay);
  };
  repeat = setTimeout(again, delay);
}
function release() {
  clearTimeout(repeat);
}
onBeforeUnmount(release);
const fields = computed(() => [
  { index: 0 as const, label: list('filter.bpmMin') },
  { index: 1 as const, label: list('filter.bpmMax') },
]);
</script>

<template>
  <FilterMenu
    :label="list('filter.chart')"
    :active="active"
    :matched="props.matched"
    :matched-text="list('filter.matched')"
    :selected="props.chart.length + (props.value ? 1 : 0)"
    class="chart-filter"
    @clear="emit('clear')"
  >
    <template #value>{{ props.chart.length + (props.value ? 1 : 0) }}</template>
    <FilterOption
      v-for="key in chartKeys"
      :key="key"
      bare
      :checked="props.chart.includes(key)"
      :count="props.counts.get(key) ?? 0"
      :disabled="!props.counts.get(key)"
      @toggle="emit('toggle', key)"
    >
      {{ list(`filter.chart.${key}`) }}
    </FilterOption>
    <div class="chart-filter__bpm">
      <span class="chart-filter__label">{{ list('filter.bpm') }}</span>
      <MusicRangeSlider
        :bars="bars"
        :color="color"
        :labels="[list('filter.bpmMin'), list('filter.bpmMax')]"
        :min="props.bounds[0]"
        :max="props.bounds[1]"
        :scale="[first, last + 10]"
        :ticks="ticks"
        faded
        tooltip
        :value="props.value"
        @change="(value) => emit('bpm', value)"
        @preview="preview"
      />
      <div class="chart-filter__fields">
        <template v-for="field in fields" :key="field.index">
          <span v-if="field.index === 1" class="chart-filter__dash">～</span>
          <div
            role="group"
            :aria-label="field.label"
            class="chart-filter__field"
          >
            <button
              type="button"
              :aria-label="list('filter.decrease', { name: field.label })"
              @pointerdown="hold(field.index, -1, $event)"
              @pointerup="release"
              @pointerleave="release"
              @pointercancel="release"
              @keydown.enter.prevent="nudge(field.index, -1)"
              @keydown.space.prevent="nudge(field.index, -1)"
            >
              <Minus :size="16" aria-hidden="true" />
            </button>
            <input
              type="number"
              inputmode="numeric"
              :aria-label="field.label"
              :min="props.bounds[0]"
              :max="props.bounds[1]"
              :value="range[field.index]"
              @change="typed(field.index, $event)"
              @keydown.enter="typed(field.index, $event)"
            />
            <button
              type="button"
              :aria-label="list('filter.increase', { name: field.label })"
              @pointerdown="hold(field.index, 1, $event)"
              @pointerup="release"
              @pointerleave="release"
              @pointercancel="release"
              @keydown.enter.prevent="nudge(field.index, 1)"
              @keydown.space.prevent="nudge(field.index, 1)"
            >
              <Plus :size="16" aria-hidden="true" />
            </button>
          </div>
        </template>
      </div>
    </div>
  </FilterMenu>
</template>

<style scoped>
.chart-filter :deep(.filter-popover) {
  width: 440px;
  max-height: min(85vh, 760px);
}
@media (max-width: 640px) {
  .chart-filter :deep(.filter-popover) {
    width: auto;
  }
}
.chart-filter__bpm {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 10px;
  padding: 16px 10px 4px;
  border-top: 1px solid var(--border);
}
.chart-filter__label {
  margin-bottom: 30px;
  font-size: 13px;
  color: var(--text-muted);
}
.chart-filter__fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.chart-filter__dash {
  color: var(--text-muted);
}
.chart-filter__field {
  min-width: 0;
  display: flex;
  align-items: center;
  height: 40px;
  border: 1px solid var(--border-control, var(--border));
  border-radius: 10px;
  background: var(--surface);
  overflow: hidden;
}
.chart-filter__field button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 100%;
  border: 0;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  touch-action: manipulation;
}
@media (hover: hover) {
  .chart-filter__field button:hover {
    background: var(--surface-sunken);
  }
}
.chart-filter__field button:first-child {
  border-right: 1px solid var(--border);
}
.chart-filter__field button:last-child {
  border-left: 1px solid var(--border);
}
.chart-filter__field input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 15px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  appearance: textfield;
  -moz-appearance: textfield;
}
.chart-filter__field input::-webkit-inner-spin-button,
.chart-filter__field input::-webkit-outer-spin-button {
  appearance: none;
  margin: 0;
}
.chart-filter__field:focus-within {
  outline: 2px solid var(--focus-ring);
  outline-offset: -1px;
}
</style>
