<script setup lang="ts">
import type { ChartModel } from '~/utils/chart-layout';
import {
  chartAt,
  formatBpmValue,
  formatSpeed,
  formatChartTenths,
} from '~/utils/chart-layout';
import {
  type Difficulty,
  difficultyName,
  formatClock,
  type MusicItem,
} from '~/utils/music';

/**
 * The BPM and scroll speed strip under the chart (P2MusicDetail 11): the
 * whole song on one line, the part of the chart in view highlighted.
 * Hovering shows the time, BPM and speed; a click plays from there (on touch
 * a tap shows the tip first); dragging scrolls the chart.
 */
const props = defineProps<{
  bpm: MusicItem['bpm'];
  difficulty: Difficulty;
  /** A time hovered in the chart, drawn as a line here. */
  hoverTime: null | number;
  model: ChartModel;
  /** The playback position in ms while this song is loaded, else null. */
  playTime: null | number;
  /** The whole song in ms. */
  total: number;
  /** The chart's range in view, in ms. */
  view: [number, number];
}>();
const emit = defineEmits<{
  hover: [time: null | number];
  /** Scroll the chart to a time (drag). */
  scroll: [time: number];
  seek: [time: number];
}>();
const tc = useChartText();

const share = (time: number) =>
  Math.min(1, Math.max(0, time / Math.max(1, props.total)));
const pct = (time: number) => `${(share(time) * 100).toFixed(2)}%`;

const fevers = computed(() =>
  props.model.fevers.map((fever) => ({
    ...fever,
    title: `${tc(`toggle.${fever.kind}`)} ${formatClock(fever.start)}–${formatClock(fever.end)}`,
  })),
);

// BPM: segments of a second or more; a drift within 5 % shows as "≈190".
const BPM_TOLERANCE = 0.05;
const bpmRow = computed(() => {
  const bpm = props.bpm;
  if (!bpm) return null;
  const segments = bpm.segments.map((segment, i) => {
    const start = segment.start * 1000;
    const end =
      segment.end === null
        ? (bpm.segments[i + 1]?.start ?? props.total / 1000) * 1000
        : segment.end * 1000;
    return {
      bpm: segment.bpm,
      end: Math.max(start, i === bpm.segments.length - 1 ? props.total : end),
      other:
        bpm.variable &&
        Math.abs(segment.bpm - bpm.main) > bpm.main * BPM_TOLERANCE,
      start,
    };
  });
  const drift = !bpm.variable && bpm.min !== bpm.max;
  const labels: { at: number; other: boolean; text: string }[] = [];
  if (!bpm.variable)
    labels.push({
      at: props.total / 2,
      other: false,
      text: `${drift ? '≈' : ''}${formatBpmValue(Math.round(bpm.main))}`,
    });
  else
    for (const segment of segments) {
      const at = (segment.start + segment.end) / 2;
      const previous = labels.at(-1);
      if (previous && share(at) - share(previous.at) < 0.04) continue;
      labels.push({
        at,
        other: segment.other,
        text: formatBpmValue(segment.bpm),
      });
    }
  return {
    aria: segments
      .map(
        (segment) =>
          `${formatClock(segment.start)} ${formatBpmValue(segment.bpm)}`,
      )
      .join('、'),
    labels,
    main: `${drift ? '≈' : ''}${formatBpmValue(Math.round(bpm.main))}`,
    range: bpm.variable
      ? `${formatBpmValue(Math.round(bpm.min))}–${formatBpmValue(Math.round(bpm.max))}`
      : null,
    segments: bpm.variable ? segments : [],
  };
});

// Scroll speed on a log scale from ×¼ (bottom) to ×4 (top), ×1 in the middle.
const speedY = (multiplier: number) =>
  multiplier <= 0
    ? 41
    : Math.min(41, Math.max(3, 22 - Math.log2(multiplier) * 9.5));
const speedLine = computed(() => {
  const x = (time: number) => (share(time) * 1000).toFixed(2);
  const points: string[] = [];
  const stops: { almost: boolean; width: string; x: string }[] = [];
  for (const span of props.model.speed) {
    const y = speedY(span.multiplier).toFixed(2);
    points.push(`${x(span.start)},${y}`, `${x(span.end)},${y}`);
    if (span.multiplier < 0.1)
      stops.push({
        almost: span.multiplier > 0,
        width: Math.max(
          0.6,
          (share(span.end) - share(span.start)) * 1000,
        ).toFixed(2),
        x: x(span.start),
      });
  }
  const last = props.model.speed.at(-1);
  if (last && share(last.end) < 1)
    points.push(`1000.00,${speedY(last.multiplier).toFixed(2)}`);
  const line = points.join(' ');
  return { area: `0,22 ${line} 1000,22`, line, stops };
});

// Change points: BPM changes of the segments and every speed change.
const changes = computed(() => {
  const list: { kind: 'bpm' | 'speed'; time: number; title: string }[] = [];
  const row = bpmRow.value;
  if (row)
    for (const segment of row.segments.slice(1))
      list.push({
        kind: 'bpm',
        time: segment.start,
        title: `${formatChartTenths(segment.start)}・BPM ${formatBpmValue(segment.bpm)}`,
      });
  for (const [time, multiplier] of props.model.speedPoints)
    list.push({
      kind: 'speed',
      time,
      title: `${formatChartTenths(time)}・${tc('strip.speedTip', { speed: formatSpeed(multiplier) })}`,
    });
  list.sort((a, b) => a.time - b.time);
  const labels: typeof list = [];
  for (const item of list) {
    const previous = labels.at(-1);
    if (!previous || item.time - previous.time >= 4000) labels.push(item);
  }
  return { labels, list };
});

const ticks = computed(() => {
  const list: { at: string; half: boolean; text: string }[] = [];
  for (let time = 30_000; time < props.total - 8000; time += 30_000)
    list.push({
      at: pct(time),
      half: time % 60_000 !== 0,
      text: formatClock(time),
    });
  return list;
});

const playPosition = computed(() =>
  props.playTime === null ? null : share(props.playTime).toFixed(4),
);

const overlay = computed(() => ({
  '--p': share(props.view[0]).toFixed(4),
  '--w': (share(props.view[1]) - share(props.view[0])).toFixed(4),
}));

// Pointer: hover tip, click plays, drag scrolls the chart, touch tap = tip.
const box = ref<HTMLElement | null>(null);
const tap = ref<null | number>(null);
/** The pointer is over the strip: only then the tip shows here. */
const own = ref(false);
function timeFromEvent(event: PointerEvent) {
  const el = box.value!;
  const graph = el.querySelector<HTMLElement>('.chart-speed__graph');
  const rect = (graph ?? el).getBoundingClientRect();
  return Math.round(
    Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) *
      props.total,
  );
}
let down: null | { pointer: string; x: number } = null;
let dragged = false;
function onDown(event: PointerEvent) {
  if ((event.target as HTMLElement).closest('button')) return;
  down = { pointer: event.pointerType, x: event.clientX };
  dragged = false;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}
function onMove(event: PointerEvent) {
  const time = timeFromEvent(event);
  if (down && Math.abs(event.clientX - down.x) > 6) dragged = true;
  if (down && dragged) {
    emit('scroll', time);
    tap.value = null;
  }
  if (event.pointerType !== 'touch') {
    own.value = true;
    emit('hover', time);
  }
}
function onUp(event: PointerEvent) {
  const start = down;
  down = null;
  if (!start || dragged) return;
  const time = timeFromEvent(event);
  if (start.pointer === 'touch') {
    tap.value = time;
    emit('hover', time);
    return;
  }
  emit('seek', time);
}
function onLeave(event: PointerEvent) {
  if (event.pointerType === 'touch' || down) return;
  own.value = false;
  emit('hover', null);
}
function playFromTip() {
  if (tap.value === null) return;
  emit('seek', tap.value);
  tap.value = null;
  emit('hover', null);
}

const linePosition = computed(() => {
  const time = tap.value ?? props.hoverTime;
  return time === null ? null : share(time).toFixed(4);
});
const tip = computed(() => {
  const time = tap.value ?? (own.value ? props.hoverTime : null);
  if (time === null) return null;
  const at = chartAt(props.model, time);
  let bpm = at.bpm;
  const row = bpmRow.value;
  if (props.bpm && !props.bpm.variable) bpm = props.bpm.main;
  else if (row)
    for (const segment of row.segments)
      if (segment.start <= time) bpm = segment.bpm;
  return {
    bpm: formatBpmValue(Math.round(bpm * 10) / 10),
    p: share(time).toFixed(4),
    speed: formatSpeed(at.speed),
    time: formatClock(time),
    touch: tap.value !== null,
  };
});
</script>

<template>
  <div
    ref="box"
    class="chart-speed"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointerleave="onLeave"
  >
    <div class="chart-speed__view" aria-hidden="true" :style="overlay" />
    <template v-if="playPosition !== null">
      <div
        class="chart-speed__playhead"
        aria-hidden="true"
        :style="{ '--p': playPosition }"
      />
      <div
        class="chart-speed__playdot"
        aria-hidden="true"
        :style="{ '--p': playPosition }"
      />
    </template>
    <div
      v-if="linePosition"
      class="chart-speed__line"
      aria-hidden="true"
      :style="{ '--p': linePosition }"
    />
    <template v-if="tip">
      <div class="chart-speed__tip" role="tooltip" :style="{ '--p': tip.p }">
        <b>{{ tip.time }}</b>
        <span>BPM {{ tip.bpm }}</span>
        <span>{{ tc('strip.speedTip', { speed: tip.speed }) }}</span>
        <button
          v-if="tip.touch"
          type="button"
          class="chart-speed__play"
          @click.stop="playFromTip"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
          {{ tc('chart.playHereTouch') }}
        </button>
        <span v-else class="chart-speed__play">
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
          {{ tc('chart.playHere') }}
        </span>
      </div>
    </template>

    <div class="chart-speed__row">
      <div class="chart-speed__label">
        <b>{{ tc('strip.events') }}</b>
        <span class="chart-speed__muted">{{ tc('strip.eventsSub') }}</span>
      </div>
      <div
        class="chart-speed__events"
        role="img"
        :aria-label="tc('strip.eventsAria')"
      >
        <span
          v-for="fever in fevers"
          :key="`${fever.kind}${fever.start}`"
          class="chart-speed__fever"
          :class="`is-${fever.kind}`"
          :title="fever.title"
          :style="{
            left: pct(fever.start),
            width: `${((share(fever.end) - share(fever.start)) * 100).toFixed(2)}%`,
          }"
        />
        <span
          v-for="skill in model.skills"
          :key="skill.time"
          class="chart-speed__skill"
          :title="`SP${skill.number} ${formatClock(skill.time)}`"
          :style="{ left: pct(skill.time) }"
          >SP{{ skill.number }}</span
        >
      </div>
      <span />
    </div>

    <template v-if="bpmRow">
      <div class="chart-speed__row">
        <span class="chart-speed__spacer" />
        <div class="chart-speed__bpm-labels">
          <span
            v-for="label in bpmRow.labels"
            :key="label.at"
            :class="{ 'is-other': label.other }"
            :style="{ left: pct(label.at) }"
            >{{ label.text }}</span
          >
        </div>
        <span />
      </div>
      <div class="chart-speed__row">
        <div class="chart-speed__label">
          <b>BPM</b>
          <span class="chart-speed__nums">
            <b>{{ bpmRow.main }}</b>
            <span v-if="bpmRow.range" class="chart-speed__muted"
              >（{{ bpmRow.range }}）</span
            >
          </span>
        </div>
        <div
          class="chart-speed__bpm"
          role="img"
          :aria-label="`BPM：${bpmRow.aria}`"
        >
          <span
            v-for="segment in bpmRow.segments"
            :key="segment.start"
            :class="{ 'is-other': segment.other }"
            :title="`${formatClock(segment.start)}–${formatClock(segment.end)}・BPM ${formatBpmValue(segment.bpm)}`"
            :style="{
              left: pct(segment.start),
              width: `${((share(segment.end) - share(segment.start)) * 100).toFixed(2)}%`,
            }"
          />
        </div>
        <span />
      </div>
    </template>

    <div class="chart-speed__row chart-speed__row--speed">
      <div class="chart-speed__label">
        <b>{{ tc('strip.speed') }}</b>
        <span class="chart-speed__muted chart-speed__nums">{{
          model.speedChanges
            ? tc('strip.speedChanges', {
                difficulty: difficultyName(difficulty),
                n: model.speedChanges,
              })
            : tc('strip.speedNone', { difficulty: difficultyName(difficulty) })
        }}</span>
      </div>
      <div
        class="chart-speed__graph"
        role="img"
        :aria-label="
          tc('strip.speedAria', {
            difficulty: difficultyName(difficulty),
            n: model.speedChanges,
          })
        "
      >
        <svg viewBox="0 0 1000 44" preserveAspectRatio="none">
          <rect
            v-for="stop in speedLine.stops"
            :key="stop.x"
            :x="stop.x"
            y="0"
            :width="stop.width"
            height="44"
            :class="stop.almost ? 'is-almost' : 'is-stop'"
          />
          <line
            x1="0"
            y1="22"
            x2="1000"
            y2="22"
            class="chart-speed__one"
            vector-effect="non-scaling-stroke"
          />
          <polygon :points="speedLine.area" class="chart-speed__area" />
          <polyline
            :points="speedLine.line"
            class="chart-speed__curve"
            vector-effect="non-scaling-stroke"
          />
        </svg>
      </div>
      <div class="chart-speed__axis" aria-hidden="true">
        <span style="top: -4px">×4</span>
        <span style="top: 15px">×1</span>
        <span style="top: 34px">×¼</span>
      </div>
    </div>

    <div class="chart-speed__row">
      <div class="chart-speed__label">
        <b>{{ tc('strip.changes') }}</b>
        <span class="chart-speed__muted">{{
          changes.list.length
            ? tc('strip.changesCount', { n: changes.list.length })
            : tc('strip.none')
        }}</span>
      </div>
      <div class="chart-speed__changes">
        <span
          v-for="item in changes.list"
          :key="`${item.kind}${item.time}`"
          class="chart-speed__mark"
          :class="`is-${item.kind}`"
          :title="item.title"
          :style="{ left: pct(item.time) }"
        />
        <span
          v-for="item in changes.labels"
          :key="`l${item.kind}${item.time}`"
          class="chart-speed__mark-label"
          :class="`is-${item.kind}`"
          :style="{ left: pct(item.time) }"
          >{{ formatChartTenths(item.time) }}</span
        >
      </div>
      <span />
    </div>

    <div class="chart-speed__row">
      <span class="chart-speed__spacer" />
      <div class="chart-speed__ticks" aria-hidden="true">
        <span style="left: 0; transform: none">0:00</span>
        <span
          v-for="tick in ticks"
          :key="tick.text"
          :class="{ 'is-half': tick.half }"
          :style="{ left: tick.at }"
          >{{ tick.text }}</span
        >
        <span style="right: 0; left: auto; transform: none">{{
          formatClock(total)
        }}</span>
      </div>
      <span />
    </div>
  </div>
</template>

<style scoped>
.chart-speed {
  --sp-text: #3e3536;
  --sp-muted: #6a6161;
  --sp-bpm-main: #d9cdd0;
  --sp-bpm-other: #ff7aa8;
  --sp-bpm-mark: #b7113a;
  --sp-speed: #2f74c0;
  --sp-speed-area: #2f74c01f;
  --sp-one: #b9aeb0;
  --sp-view: #d6324f14;
  --sp-tip-bg: #3e3536;
  --sp-tip-text: #ffffff;
  --sp-play: #d6324f;
  --sp-play-ring: #fff8f9;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px 10px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  color: var(--sp-text);
  cursor: crosshair;
  touch-action: pan-y;
  user-select: none;
}
html[data-theme$='dark'] .chart-speed {
  --sp-text: #f3e9ea;
  --sp-muted: #d4c4c7;
  --sp-bpm-main: #5a474d;
  --sp-bpm-mark: #ff9fc0;
  --sp-speed: #8cc4ff;
  --sp-speed-area: #8cc4ff22;
  --sp-one: #7a676d;
  --sp-view: #ff7aa81f;
  --sp-tip-bg: #f3e9ea;
  --sp-tip-text: #2a1f22;
  --sp-play: #ff8a96;
  --sp-play-ring: #261a1d;
}
.chart-speed__view,
.chart-speed__line,
.chart-speed__playhead,
.chart-speed__playdot,
.chart-speed__tip {
  --x: calc(154px + (100% - 202px) * var(--p));
}
/* The playback position (P2MusicDetailPlayStates 1), in step with the chart. */
.chart-speed__playhead {
  position: absolute;
  top: 6px;
  bottom: 24px;
  left: var(--x);
  width: 0;
  border-left: 2px solid var(--sp-play);
  pointer-events: none;
  z-index: 2;
}
.chart-speed__playdot {
  position: absolute;
  top: 2px;
  left: var(--x);
  width: 10px;
  height: 10px;
  margin-left: -4px;
  border-radius: 50%;
  background: var(--sp-play);
  box-shadow: 0 0 0 2px var(--sp-play-ring);
  pointer-events: none;
  z-index: 2;
}
.chart-speed__view {
  position: absolute;
  top: 6px;
  bottom: 24px;
  left: var(--x);
  width: calc((100% - 202px) * var(--w));
  min-width: 4px;
  border-radius: 6px;
  background: var(--sp-view);
  pointer-events: none;
}
.chart-speed__line {
  position: absolute;
  top: -4px;
  bottom: 28px;
  left: var(--x);
  width: 0;
  border-left: 1.5px solid var(--sp-text);
  pointer-events: none;
  z-index: 2;
}
.chart-speed__tip {
  position: absolute;
  top: -30px;
  left: clamp(120px, var(--x), calc(100% - 120px));
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border-radius: 8px;
  background: var(--sp-tip-bg);
  color: var(--sp-tip-text);
  font-size: 12px;
  line-height: 16px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 4px 12px #0003;
  z-index: 6;
  pointer-events: none;
}
.chart-speed__play {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 0 0 8px;
  border: 0;
  border-left: 1px solid currentColor;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 700;
}
button.chart-speed__play {
  pointer-events: auto;
  cursor: pointer;
}
.chart-speed__row {
  display: grid;
  grid-template-columns: 128px minmax(0, 1fr) 22px;
  column-gap: 10px;
  align-items: center;
}
.chart-speed__row--speed {
  margin-top: 6px;
}
.chart-speed__label {
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-size: 12px;
  line-height: 16px;
}
.chart-speed__label > b {
  font-size: 13px;
  color: var(--sp-text);
}
.chart-speed__muted {
  color: var(--sp-muted);
  white-space: nowrap;
}
.chart-speed__nums {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.chart-speed__events {
  position: relative;
  height: 20px;
}
.chart-speed__fever {
  position: absolute;
  top: 6px;
  height: 8px;
  border-radius: 4px;
  background: #e879f9;
}
.chart-speed__fever.is-feverCharge {
  background: #ffb347;
}
.chart-speed__skill {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 4px;
  border-radius: 4px;
  background: #4fd8d0;
  color: #0b3b38;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}
.chart-speed__bpm-labels {
  position: relative;
  height: 16px;
}
.chart-speed__bpm-labels > span {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  font-size: 12px;
  font-weight: 700;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.chart-speed__bpm-labels > .is-other {
  color: var(--sp-bpm-mark);
}
.chart-speed__bpm {
  position: relative;
  height: 12px;
  border-radius: 6px;
  overflow: hidden;
  background: var(--sp-bpm-main);
}
.chart-speed__bpm > span {
  position: absolute;
  top: 0;
  bottom: 0;
  background: var(--sp-bpm-main);
}
.chart-speed__bpm > .is-other {
  background: var(--sp-bpm-other);
}
.chart-speed__graph svg {
  display: block;
  width: 100%;
  height: 44px;
  overflow: visible;
}
.chart-speed__one {
  stroke: var(--sp-one);
  stroke-dasharray: 4 4;
  stroke-width: 1;
}
.chart-speed__area {
  fill: var(--sp-speed-area);
}
.chart-speed__curve {
  fill: none;
  stroke: var(--sp-speed);
  stroke-width: 2;
  stroke-linejoin: round;
}
.is-stop {
  fill: #6fb6ff55;
}
.is-almost {
  fill: #6fb6ff26;
}
.chart-speed__axis {
  position: relative;
  height: 44px;
}
.chart-speed__axis > span {
  position: absolute;
  left: 0;
  font-size: 10px;
  line-height: 14px;
  color: var(--sp-muted);
  font-variant-numeric: tabular-nums;
}
.chart-speed__changes {
  position: relative;
  height: 24px;
}
.chart-speed__mark {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-bottom: 8px solid var(--sp-speed);
}
.chart-speed__mark.is-bpm {
  border-bottom-color: var(--sp-bpm-mark);
}
.chart-speed__mark-label {
  position: absolute;
  top: 10px;
  transform: translateX(-50%);
  font-size: 10px;
  line-height: 12px;
  color: var(--sp-speed);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.chart-speed__mark-label.is-bpm {
  color: var(--sp-bpm-mark);
}
.chart-speed__ticks {
  position: relative;
  height: 16px;
}
.chart-speed__ticks > span {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  font-size: 11px;
  line-height: 16px;
  color: var(--sp-muted);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 640px) {
  .chart-speed {
    padding: 12px 12px 10px;
  }
  .chart-speed__view,
  .chart-speed__line,
  .chart-speed__playhead,
  .chart-speed__playdot,
  .chart-speed__tip {
    --x: calc(16px + (100% - 64px) * var(--p));
  }
  .chart-speed__view {
    width: calc((100% - 64px) * var(--w));
  }
  .chart-speed__row {
    grid-template-columns: minmax(0, 1fr) 22px;
  }
  .chart-speed__label {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: baseline;
    gap: 8px;
  }
  .chart-speed__spacer {
    display: none;
  }
  .chart-speed__mark-label,
  .chart-speed__ticks > .is-half {
    display: none;
  }
  .chart-speed__changes {
    height: 10px;
  }
}
</style>
