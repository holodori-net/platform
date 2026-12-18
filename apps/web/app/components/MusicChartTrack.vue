<script setup lang="ts">
import {
  chartAt,
  type ChartColumn,
  type ChartModel,
  type ChartShow,
  chartColors,
  COLUMN_GAP,
  COLUMN_INSET,
  COLUMN_MS,
  columnSvg,
  formatBpmValue,
  formatChartTenths,
  timeAtY,
  TRACK_HEIGHT,
  TRACK_WIDTH,
  yAt,
} from '~/utils/chart-layout';
import { formatClock } from '~/utils/music';

/**
 * The chart columns (P2MusicDetail 7): scrolls sideways, shows the hover
 * line and tip, the playback position, and turns a click into "play from
 * here". On touch a tap only shows the tip, whose button plays.
 */
const props = defineProps<{
  label: string;
  columns: ChartColumn[];
  /** Keep the playing column second from the left. */
  follow: boolean;
  /** A time hovered in the speed strip, drawn as a line here. */
  hoverTime: null | number;
  model: ChartModel;
  /** The playback position, when this chart's music is loaded. */
  playTime: null | number;
  playing: boolean;
  show: ChartShow;
}>();
const emit = defineEmits<{
  hover: [time: null | number];
  seek: [time: number];
  /** The visitor scrolled the chart by hand. */
  userScroll: [];
  /** The time range in view, for the strip's highlight. */
  view: [range: [number, number]];
}>();
const tc = useChartText();

const svgs = computed(() =>
  props.columns.map((column) =>
    columnSvg(
      props.model,
      column,
      props.show,
      {
        labelColor: 'currentColor',
        trackBorder: null,
        trackFill: chartColors.track,
      },
      formatClock,
    ),
  ),
);
const offsets = computed(() => {
  let x = 0;
  return props.columns.map((column) => {
    const at = x;
    x += column.width + COLUMN_GAP;
    return at;
  });
});

const scroller = ref<HTMLElement | null>(null);
/** The hovered or tapped time in this chart, and whether it came from touch. */
const pointer = ref<null | { time: number; touch: boolean }>(null);

function timeFromEvent(event: PointerEvent | MouseEvent, index: number) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const y = Math.min(TRACK_HEIGHT, Math.max(0, event.clientY - box.top));
  return Math.max(0, Math.round(timeAtY(index, y)));
}
function onMove(event: PointerEvent, index: number) {
  if (event.pointerType === 'touch') return;
  const time = timeFromEvent(event, index);
  pointer.value = { time, touch: false };
  emit('hover', time);
}
function onLeave(event: PointerEvent) {
  if (event.pointerType === 'touch') return;
  pointer.value = null;
  emit('hover', null);
}
let down: null | { x: number; y: number } = null;
function onDown(event: PointerEvent) {
  down = { x: event.clientX, y: event.clientY };
}
function onUp(event: PointerEvent, index: number) {
  const moved =
    down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8;
  down = null;
  if (moved) return;
  const time = timeFromEvent(event, index);
  if (event.pointerType === 'touch') {
    pointer.value = { time, touch: true };
    emit('hover', time);
    return;
  }
  emit('seek', time);
}
function playFromTip() {
  if (!pointer.value) return;
  emit('seek', pointer.value.time);
  pointer.value = null;
  emit('hover', null);
}

/** The line to draw: this chart's pointer, else the strip's hover. */
const line = computed(() => {
  const time = pointer.value?.time ?? props.hoverTime;
  if (time === null) return null;
  const index = Math.min(
    props.columns.length - 1,
    Math.floor(time / COLUMN_MS),
  );
  const at = chartAt(props.model, time);
  return {
    bpm: formatBpmValue(at.bpm),
    index,
    measure: at.measure,
    time,
    y: yAt(index, time),
  };
});
const playhead = computed(() => {
  if (props.playTime === null) return null;
  const index = Math.min(
    props.columns.length - 1,
    Math.floor(props.playTime / COLUMN_MS),
  );
  return { index, y: yAt(index, props.playTime) };
});

// Following the playback: the playing column stays second from the left.
let lastFollowed = -1;
let programmatic = 0;
function scrollToX(x: number, smooth: boolean) {
  const el = scroller.value;
  if (!el) return;
  programmatic = performance.now();
  el.scrollTo({ behavior: smooth ? 'smooth' : 'auto', left: x });
}
watch(
  () => [props.playTime, props.follow, props.playing] as const,
  ([time, follow, playing]) => {
    if (time === null || !follow || !playing) {
      lastFollowed = -1;
      return;
    }
    const index = Math.floor(time / COLUMN_MS);
    if (index === lastFollowed) return;
    lastFollowed = index;
    scrollToX(offsets.value[Math.max(0, index - 1)] ?? 0, true);
  },
);

/** Scrolls so that `time` is in the first columns (the strip asks). */
function scrollToTime(time: number, smooth = true) {
  const index = Math.min(
    props.columns.length - 1,
    Math.max(0, Math.floor(time / COLUMN_MS)),
  );
  scrollToX(offsets.value[Math.max(0, index - 1)] ?? 0, smooth);
}
defineExpose({ scrollToTime });

function timeAtX(x: number) {
  const list = offsets.value;
  let index = 0;
  for (let i = 0; i < list.length; i++) if (list[i]! <= x) index = i;
  const column = props.columns[index]!;
  const inside = Math.min(1, Math.max(0, (x - list[index]!) / column.width));
  return column.start + inside * COLUMN_MS;
}
function reportView() {
  const el = scroller.value;
  if (!el) return;
  emit('view', [
    timeAtX(el.scrollLeft),
    timeAtX(el.scrollLeft + el.clientWidth),
  ]);
}
function onScroll() {
  reportView();
}
function onUserIntent() {
  if (performance.now() - programmatic > 50) emit('userScroll');
}
let resize: null | ResizeObserver = null;
onMounted(() => {
  reportView();
  if (scroller.value) {
    resize = new ResizeObserver(reportView);
    resize.observe(scroller.value);
  }
});
onBeforeUnmount(() => resize?.disconnect());
watch(
  () => props.columns,
  () => nextTick(reportView),
);
</script>

<template>
  <div
    ref="scroller"
    class="chart-track"
    role="img"
    :aria-label="label"
    @scroll.passive="onScroll"
    @wheel.passive="onUserIntent"
    @touchstart.passive="onUserIntent"
  >
    <div
      v-for="(column, i) in columns"
      :key="column.index"
      class="chart-track__column"
      :style="{ width: `${column.width}px` }"
    >
      <!-- eslint-disable-next-line vue/no-v-html -- markup we draw ourselves -->
      <div class="chart-track__svg" v-html="svgs[i]" />
      <div
        class="chart-track__hit"
        :style="{ left: `${COLUMN_INSET}px`, width: `${TRACK_WIDTH}px` }"
        @pointermove="onMove($event, i)"
        @pointerleave="onLeave"
        @pointerdown="onDown"
        @pointerup="onUp($event, i)"
      />
      <template v-if="playhead && playhead.index === i">
        <span
          class="chart-track__playhead"
          :style="{ top: `${playhead.y - 1}px` }"
          aria-hidden="true"
        />
        <span
          class="chart-track__playlabel"
          :style="{ top: `${playhead.y - 10}px` }"
          aria-hidden="true"
          >{{ formatClock(playTime ?? 0) }}</span
        >
      </template>
      <template v-if="line && line.index === i">
        <span
          class="chart-track__line"
          :style="{ top: `${line.y - 1}px` }"
          aria-hidden="true"
        />
        <div
          v-if="pointer"
          class="chart-track__tip"
          :class="{ 'is-touch': pointer.touch }"
          :style="{ top: `${line.y}px` }"
        >
          <span
            ><b>{{ tc('chart.measure', { n: line.measure }) }}</b
            >・{{ formatChartTenths(line.time) }}・BPM {{ line.bpm }}</span
          >
          <button
            v-if="pointer.touch"
            type="button"
            class="chart-track__tip-play"
            @click="playFromTip"
          >
            ▶ {{ tc('chart.playHereTouch') }}
          </button>
          <span v-else class="chart-track__tip-hint"
            >▶ {{ tc('chart.playHere') }}</span
          >
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.chart-track {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  padding: 4px 0 8px;
  max-width: 100%;
  min-width: 0;
  color: var(--text-muted);
  scrollbar-width: thin;
}
.chart-track__column {
  flex: none;
  position: relative;
  height: 540px;
}
.chart-track__svg :deep(svg) {
  display: block;
}
html[data-theme$='dark'] .chart-track__svg :deep(svg > g > rect:first-child),
html[data-theme$='dark']
  .chart-track__svg
  :deep(svg > g > svg > rect:first-child) {
  fill: #140e10;
  stroke: #4a3a3f;
}
.chart-track__hit {
  position: absolute;
  top: 0;
  height: 520px;
  cursor: pointer;
  touch-action: pan-x pan-y;
}
.chart-track__line,
.chart-track__playhead {
  position: absolute;
  left: 28px;
  width: 96px;
  height: 2px;
  pointer-events: none;
}
.chart-track__line {
  background: #ffffff;
  box-shadow: 0 0 0 1px #0000004d;
}
.chart-track__playhead {
  background: var(--action);
  box-shadow: 0 0 6px var(--action);
}
.chart-track__playlabel {
  position: absolute;
  left: 112px;
  z-index: 2;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--action);
  color: var(--on-action);
  font-size: 12px;
  line-height: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.chart-track__tip {
  position: absolute;
  left: 130px;
  z-index: 3;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 10px;
  border-radius: 8px;
  background: #2a2023;
  color: #fff4f4;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  box-shadow: 0 4px 12px #0000004d;
  pointer-events: none;
}
.chart-track__tip.is-touch {
  pointer-events: auto;
}
html[data-theme$='dark'] .chart-track__tip {
  background: #fff4f4;
  color: #2a2023;
}
.chart-track__tip-hint {
  font-weight: 700;
}
.chart-track__tip-play {
  align-self: flex-start;
  min-height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  background: var(--action);
  color: var(--on-action);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.chart-track__column:last-child .chart-track__tip,
.chart-track__column:nth-last-child(2) .chart-track__tip {
  left: auto;
  right: calc(100% - 20px);
}
</style>
