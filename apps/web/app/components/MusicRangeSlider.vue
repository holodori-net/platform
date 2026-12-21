<script setup lang="ts">
/**
 * A two-thumb range over a histogram (P2MusicFilters 5 and 9): the bars
 * show how many songs each step or bin holds, in `color` inside the range
 * and grey outside; the thumbs set the range. A tap on a bar picks just
 * that bar, a drag across the bars picks the bars it passes. Without a
 * range (`value` null) the thumbs sit at the ends in grey. Arrow keys move
 * a thumb by `step`, Shift by ten steps. The range changes on release; a
 * range that covers everything is no range. `preview` gives the range on
 * show while it differs from `value` (under a drag, and after release
 * until the new `value` arrives), so the labels and counts around the
 * slider can follow it and nothing flashes back to the old range.
 *
 * A dragged thumb may pass the other one: the range then runs from the
 * other thumb to the pointer, so two thumbs on one value never lock.
 */
const props = defineProps<{
  /** The bars, left to right, evenly wide; each covers `from`–`to`. */
  bars: { count: number; from: number; label: string; to: number }[];
  color: string;
  /** Labels for the two thumbs. */
  labels: [string, string];
  max: number;
  min: number;
  /** Where the bars' scale starts and ends (a value's position). */
  scale: [number, number];
  step?: number;
  /**
   * Bars outside the range (or all, without one) in `color` at a third
   * instead of grey (the BPM histogram).
   */
  faded?: boolean;
  /** Show the hovered (or tapped) bar's label above it. */
  tooltip?: boolean;
  /** Values to mark under the track (the ends of the range are added). */
  ticks: number[];
  value: [number, number] | null;
}>();
const emit = defineEmits<{
  change: [value: [number, number] | null];
  /**
   * The range on show while it differs from `value`: under a drag, and
   * after release until `value` catches up (`range` null for the full
   * range). Null once `value` shows it.
   */
  preview: [value: null | { range: [number, number] | null }];
}>();
/** The bar whose label shows (`tooltip`). */
const hovered = ref<null | number>(null);

const step = computed(() => props.step ?? 1);
const draft = ref<[number, number] | null>(null);
/**
 * The range just committed, shown until `value` catches up (the parent
 * updates it a tick or more later through the URL), so the thumbs don't
 * flash back to the old range on release.
 */
const sent = ref<{ value: [number, number] | null } | null>(null);
watch(
  () => props.value,
  () => (sent.value = null),
);
const shown = computed<[number, number]>(
  () =>
    draft.value ??
    (sent.value ? sent.value.value : props.value) ?? [props.min, props.max],
);
const active = computed(
  () =>
    draft.value !== null ||
    (sent.value ? sent.value.value : props.value) !== null,
);
/** A range is no range when it covers everything. */
const asValue = ([from, to]: [number, number]): [number, number] | null =>
  from <= props.min && to >= props.max ? null : [from, to];
watch(
  () =>
    draft.value
      ? { range: asValue(draft.value) }
      : sent.value
        ? { range: sent.value.value }
        : null,
  (preview) => emit('preview', preview),
);
const position = (value: number) => {
  const [lo, hi] = props.scale;
  return `${(((value - lo) / (hi - lo)) * 100).toFixed(2)}%`;
};
const clamp = (value: number) =>
  Math.min(
    props.max,
    Math.max(props.min, Math.round(value / step.value) * step.value),
  );
const tallest = computed(() =>
  Math.max(1, ...props.bars.map((bar) => bar.count)),
);
const inRange = (bar: { from: number; to: number }) =>
  active.value && bar.to >= shown.value[0] && bar.from <= shown.value[1];
const tickMarks = computed(() => {
  const ends: number[] = active.value ? shown.value : [];
  const values = [...new Set([...props.ticks, ...ends])]
    .filter((value) => value >= props.min && value <= props.max)
    .sort((a, b) => a - b);
  return values.map((value) => ({
    bold: ends.includes(value),
    value,
  }));
});

function commit(next: [number, number]) {
  const value: [number, number] =
    next[0] <= next[1] ? next : [next[1], next[0]];
  const range = asValue(value);
  const same =
    range === props.value ||
    (range !== null &&
      props.value !== null &&
      range[0] === props.value[0] &&
      range[1] === props.value[1]);
  sent.value = same ? null : { value: range };
  draft.value = null;
  emit('change', range);
}

// --- Thumbs ---
const track = useTemplateRef<HTMLElement>('track');
function valueAt(clientX: number) {
  const rect = track.value?.getBoundingClientRect();
  if (!rect || rect.width === 0) return props.min;
  const [lo, hi] = props.scale;
  return clamp(lo + ((clientX - rect.left) / rect.width) * (hi - lo));
}
/** The value of the thumb that stays put while the other is dragged. */
let anchor: null | number = null;
function startThumb(index: 0 | 1, event: PointerEvent) {
  if (event.button !== 0) return;
  event.preventDefault();
  anchor = shown.value[index === 0 ? 1 : 0];
  draft.value = [...shown.value];
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}
function moveThumb(event: PointerEvent) {
  if (anchor === null || !draft.value) return;
  const value = valueAt(event.clientX);
  const next: [number, number] =
    value <= anchor ? [value, anchor] : [anchor, value];
  if (next[0] !== draft.value[0] || next[1] !== draft.value[1])
    draft.value = next;
}
function endThumb() {
  if (anchor === null || !draft.value) return;
  anchor = null;
  commit(draft.value);
}
/** A press on the track moves the nearer thumb there. */
function pressTrack(event: PointerEvent) {
  if (event.button !== 0 || event.target !== event.currentTarget) return;
  const value = valueAt(event.clientX);
  const [a, b] = shown.value;
  const index = Math.abs(value - a) <= Math.abs(value - b) ? 0 : 1;
  startThumb(index, event);
  moveThumb(event);
}
function key(index: 0 | 1, event: KeyboardEvent) {
  const by =
    (event.key === 'ArrowRight' || event.key === 'ArrowUp'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
        ? -1
        : 0) * (event.shiftKey ? 10 : 1);
  let next: [number, number] = [...shown.value];
  if (by) next[index] = clamp(next[index] + by * step.value);
  else if (event.key === 'Home') next[index] = props.min;
  else if (event.key === 'End') next[index] = props.max;
  else return;
  event.preventDefault();
  if (index === 0) next = [Math.min(next[0], next[1]), next[1]];
  else next = [next[0], Math.max(next[0], next[1])];
  commit(next);
}

// --- Bars: a tap picks one, a drag picks the bars it passes ---
const bars = useTemplateRef<HTMLElement>('barsEl');
let barStart: null | number = null;
function barAt(clientX: number) {
  const rect = bars.value?.getBoundingClientRect();
  if (!rect || rect.width === 0 || props.bars.length === 0) return 0;
  const index = Math.floor(
    ((clientX - rect.left) / rect.width) * props.bars.length,
  );
  return Math.min(props.bars.length - 1, Math.max(0, index));
}
function barRange(a: number, b: number): [number, number] {
  const first = props.bars[Math.min(a, b)]!;
  const last = props.bars[Math.max(a, b)]!;
  return [Math.max(props.min, first.from), Math.min(props.max, last.to)];
}
function startBars(event: PointerEvent) {
  if (event.button !== 0) return;
  event.preventDefault();
  barStart = barAt(event.clientX);
  draft.value = barRange(barStart, barStart);
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}
function moveBars(event: PointerEvent) {
  const index = barAt(event.clientX);
  hovered.value = index;
  if (barStart === null) return;
  const next = barRange(barStart, index);
  if (next[0] !== draft.value?.[0] || next[1] !== draft.value[1])
    draft.value = next;
}
function endBars() {
  if (barStart === null || !draft.value) return;
  barStart = null;
  commit(draft.value);
}
function pickBar(index: number) {
  commit(barRange(index, index));
}
</script>

<template>
  <div
    class="range-slider"
    :class="{ 'range-slider--faded': props.faded }"
    :style="{ '--range-color': props.color }"
  >
    <div
      ref="barsEl"
      class="range-slider__bars"
      @pointerdown="startBars"
      @pointermove="moveBars"
      @pointerup="endBars"
      @pointercancel="endBars"
      @pointerleave="hovered = null"
    >
      <button
        v-for="(bar, index) in props.bars"
        :key="bar.from"
        type="button"
        tabindex="-1"
        class="range-slider__bar"
        :aria-label="bar.label"
        @click.prevent
        @keydown.enter.prevent="pickBar(index)"
      >
        <span
          :class="{ 'range-slider__fill--in': inRange(bar) }"
          class="range-slider__fill"
          :style="{
            height: `${bar.count ? Math.max(3, Math.round((bar.count / tallest) * 34)) : 0}px`,
          }"
        />
        <span
          v-if="props.tooltip && hovered === index"
          role="tooltip"
          class="range-slider__tip"
          >{{ bar.label }}</span
        >
      </button>
    </div>
    <div
      ref="track"
      class="range-slider__track"
      :class="{ 'range-slider__track--active': active }"
      @pointerdown="pressTrack"
      @pointermove="moveThumb"
      @pointerup="endThumb"
      @pointercancel="endThumb"
    >
      <span class="range-slider__rail" aria-hidden="true" />
      <span
        v-if="active"
        class="range-slider__span"
        aria-hidden="true"
        :style="{
          left: position(shown[0]),
          right: `calc(100% - ${position(shown[1])})`,
        }"
      />
      <span
        v-for="index in [0, 1] as const"
        :key="index"
        role="slider"
        tabindex="0"
        class="range-slider__thumb"
        :aria-label="props.labels[index]"
        :aria-valuemin="props.min"
        :aria-valuemax="props.max"
        :aria-valuenow="shown[index]"
        :style="{ left: position(shown[index]) }"
        @pointerdown.stop="startThumb(index, $event)"
        @pointermove="moveThumb"
        @pointerup="endThumb"
        @pointercancel="endThumb"
        @keydown="key(index, $event)"
        ><span
      /></span>
    </div>
    <div class="range-slider__ticks" aria-hidden="true">
      <span
        v-for="tick in tickMarks"
        :key="tick.value"
        :class="{ 'range-slider__tick--bold': tick.bold }"
        :style="{ left: position(tick.value) }"
        >{{ tick.value }}</span
      >
    </div>
  </div>
</template>

<style scoped>
.range-slider {
  padding: 0 2px;
  touch-action: none;
  user-select: none;
}
.range-slider__bars {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 34px;
  cursor: pointer;
}
.range-slider__bar {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: stretch;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}
.range-slider__tip {
  position: absolute;
  z-index: 1;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--text);
  color: var(--surface);
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
}
html[data-theme$='dark'] .range-slider__tip {
  color: var(--canvas);
}
.range-slider__fill {
  display: block;
  border-radius: 3px 3px 0 0;
  background: color-mix(in srgb, var(--border-control) 26%, var(--border));
  opacity: 0.7;
}
.range-slider__fill--in,
html[data-theme$='dark'] .range-slider__fill--in {
  background: var(--range-color);
  opacity: 1;
}
.range-slider--faded .range-slider__fill,
html[data-theme$='dark'] .range-slider--faded .range-slider__fill {
  background: var(--range-color);
  opacity: 0.35;
}
.range-slider--faded .range-slider__fill--in {
  opacity: 1;
}
@media (hover: hover) {
  .range-slider__bar:hover .range-slider__fill {
    opacity: 1;
  }
}
.range-slider__track {
  position: relative;
  height: 36px;
  cursor: pointer;
}
.range-slider__rail,
.range-slider__span {
  position: absolute;
  top: 50%;
  height: 4px;
  margin-top: -2px;
  border-radius: 2px;
  pointer-events: none;
}
.range-slider__rail {
  left: 0;
  right: 0;
  background: var(--border);
}
.range-slider__span {
  background: var(--range-color);
}
.range-slider__thumb {
  position: absolute;
  top: 50%;
  width: 40px;
  height: 40px;
  margin: -20px 0 0 -20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  cursor: grab;
  touch-action: none;
}
.range-slider__thumb > span {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  /* fixed-colour: slider knobs are white in light and dark, as designed. */
  background: #fff;
  border: 2px solid var(--border-control);
  box-shadow: 0 1px 3px #0000002e;
}
.range-slider__track--active .range-slider__thumb > span {
  border-color: var(--range-color);
}
.range-slider__thumb:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -6px;
}
.range-slider__ticks {
  position: relative;
  height: 16px;
  margin-top: -4px;
}
.range-slider__ticks span {
  position: absolute;
  transform: translateX(-50%);
  font-size: 11px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.range-slider__ticks .range-slider__tick--bold {
  font-weight: 700;
  color: var(--text);
}
</style>
