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
import { followOffset, SmoothFollow } from '~/utils/chart-follow';
import { formatClock } from '~/utils/music';

/**
 * The chart columns (P2MusicDetail 7): scrolls sideways, shows the hover
 * line and tip, the playback position, and turns a click into "play from
 * here". On touch the first tap shows the tip; a second tap on the same
 * spot plays from there.
 */
const props = defineProps<{
  label: string;
  /** The playback bar, which covers the bottom of the view. */
  bar: HTMLElement | null;
  columns: ChartColumn[];
  /** Keep the playhead in the middle of the view. */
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
/** The middle of a column's track in the scroll box content (px). */
const trackMiddle = (index: number) =>
  (offsets.value[index] ?? 0) + COLUMN_INSET + TRACK_WIDTH / 2;

const scroller = ref<HTMLElement | null>(null);
/** The hovered or tapped time in this chart, and whether it came from touch. */
const pointer = ref<null | { time: number; touch: boolean }>(null);
/** Where the last touch tap was, to tell a second tap on the same spot. */
let lastTap: null | { x: number; y: number } = null;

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
    !down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8;
  down = null;
  if (moved) return;
  const time = timeFromEvent(event, index);
  if (event.pointerType === 'touch') {
    const again =
      lastTap &&
      Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) <= 16;
    if (!again) {
      lastTap = { x: event.clientX, y: event.clientY };
      pointer.value = { time, touch: true };
      emit('hover', time);
      // The spot has to stay under the finger for the second tap.
      if (props.playing) emit('userScroll');
      return;
    }
    lastTap = null;
    pointer.value = null;
    emit('hover', null);
  }
  emit('seek', time);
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

// ——— Following the playback ———

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const moveX = new SmoothFollow();
const moveY = new SmoothFollow();
let movedAt = 0;
/** Going back to the playhead from anywhere on the page. */
let returning = false;
/** The column the reduced motion follow last showed. */
let shownColumn = -1;
function stopMoving() {
  moveX.reset();
  moveY.reset();
  shownColumn = -1;
}
/** The bottom of the free view: above the playback bar where it sticks. */
function viewBottom() {
  if (!props.bar) return window.innerHeight;
  const gap = parseFloat(getComputedStyle(props.bar).bottom) || 0;
  return window.innerHeight - gap - props.bar.offsetHeight;
}
/** Runs on every frame while following, also while the song loads: keeps the playhead in the middle. */
function follow() {
  const el = scroller.value;
  const head = playhead.value;
  if (!el || !head) return;
  const now = performance.now() / 1000;
  const left = Math.min(
    el.scrollWidth - el.clientWidth,
    Math.max(0, trackMiddle(head.index) - el.clientWidth / 2),
  );
  const track = el.querySelector('.chart-track__hit')!.getBoundingClientRect();
  const view = {
    bottom: viewBottom(),
    line: track.top + head.y,
    top: 0,
    trackBottom: track.bottom,
    trackTop: track.top,
  };
  const top = window.scrollY + followOffset(view, returning);
  if (Math.abs(top - window.scrollY) < 1) returning = false;
  if (calm()) {
    // No constant motion: only to another column or a playhead out of view.
    if (shownColumn !== head.index) el.scrollLeft = left;
    shownColumn = head.index;
    if (view.line < view.top || view.line > view.bottom)
      window.scrollTo({ behavior: 'instant', top });
    return;
  }
  const seconds = Math.min(0.05, now - movedAt);
  movedAt = now;
  const jump = 24;
  el.scrollLeft = moveX.next(left, el.scrollLeft, seconds, jump);
  window.scrollTo({
    behavior: 'instant',
    left: window.scrollX,
    top: moveY.next(top, window.scrollY, seconds, jump),
  });
}
let followFrame = 0;
watch(
  () => props.follow && props.playing,
  (on) => {
    cancelAnimationFrame(followFrame);
    stopMoving();
    if (!on) {
      returning = false;
      return;
    }
    const run = () => {
      follow();
      followFrame = requestAnimationFrame(run);
    };
    followFrame = requestAnimationFrame(run);
  },
);
onBeforeUnmount(() => cancelAnimationFrame(followFrame));

/** Shows the column of `time` (the strip asks). */
function scrollToTime(time: number) {
  const index = Math.min(
    props.columns.length - 1,
    Math.max(0, Math.floor(time / COLUMN_MS)),
  );
  const el = scroller.value;
  if (el) el.scrollLeft = trackMiddle(index) - el.clientWidth / 2;
}
/** Goes back to the playhead from wherever the page is. */
function showPlayhead() {
  returning = true;
}

defineExpose({ scrollToTime, showPlayhead });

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
// Scrolling the page by hand ends the following too: a wheel, a finger, the
// scrollbar or a key. Moving the controls of the playback bar does not.
const SCROLL_KEYS = [
  'ArrowDown',
  'ArrowUp',
  'End',
  'Home',
  'PageDown',
  'PageUp',
];
function onPageMove(event: Event) {
  if (!props.playing || !props.follow) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target && props.bar?.contains(target)) return;
  if (event instanceof WheelEvent && event.ctrlKey) return; // zoom
  if (event instanceof KeyboardEvent) {
    if (!SCROLL_KEYS.includes(event.key)) return;
    if (target?.closest('input, textarea, select, [role="slider"]')) return;
  }
  if (event.type === 'pointerdown') {
    const { clientX, clientY } = event as PointerEvent;
    const box = scroller.value;
    const onPageBar = clientX >= document.documentElement.clientWidth;
    const onChartBar =
      !!box &&
      target === box &&
      clientY >= box.getBoundingClientRect().top + box.clientHeight;
    if (!onPageBar && !onChartBar) return;
  }
  emit('userScroll');
}
const pageMoves = ['keydown', 'pointerdown', 'touchmove', 'wheel'] as const;
onMounted(() => {
  for (const type of pageMoves)
    window.addEventListener(type, onPageMove, { passive: true });
});
onBeforeUnmount(() => {
  for (const type of pageMoves) window.removeEventListener(type, onPageMove);
});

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
    @scroll.passive="reportView"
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
          :style="{ '--y': `${line.y}px` }"
        >
          <span
            ><b>{{ tc('chart.measure', { n: line.measure }) }}</b
            >・{{ formatChartTenths(line.time) }}・BPM {{ line.bpm }}</span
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
  height: 670px;
}
.chart-track__svg :deep(svg) {
  display: block;
}
html[data-theme$='dark'] .chart-track__svg :deep(svg > g > rect:first-child),
html[data-theme$='dark']
  .chart-track__svg
  :deep(svg > g > svg > rect:first-child) {
  /* fixed-colour: the chart stage and its judgement line, the same in every theme. */
  fill: #140e10;
  stroke: #4a3a3f;
}
.chart-track__hit {
  position: absolute;
  top: 0;
  height: 650px;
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
  /* fixed-colour: the chart stage and its judgement line, the same in every theme. */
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
/* Beside the line, kept inside the track so the scroll box never cuts it. */
.chart-track__tip {
  position: absolute;
  top: clamp(17px, var(--y), 633px);
  left: 130px;
  z-index: 3;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--text);
  color: var(--canvas);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 4px 12px #0000004d;
  pointer-events: none;
}
.chart-track__column:last-child .chart-track__tip,
.chart-track__column:nth-last-child(2) .chart-track__tip {
  left: auto;
  right: calc(100% - 20px);
}
</style>
