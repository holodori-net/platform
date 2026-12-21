<script setup lang="ts">
import {
  ArrowDown,
  LoaderCircle,
  Pause,
  Play,
  RotateCw,
  Volume2,
  VolumeX,
} from '@lucide/vue';

import { type PlayerRate, playerRates } from '~/utils/music-player';
import { formatClock } from '~/utils/music';

/**
 * The chart playback bar (P2MusicDetail 12, P2MusicDetailPlayStates): always
 * shown under the chart and sticky at the bottom of the screen while the
 * chart section is on it. It drives the site's one music player.
 */
const props = defineProps<{
  /** Current position in ms (0 while another song is loaded). */
  current: number;
  /** Song length in ms. */
  duration: number;
  error: boolean;
  label: string;
  loading: boolean;
  muted: boolean;
  playing: boolean;
  rate: PlayerRate;
  title: string;
  volume: number;
}>();
const follow = defineModel<boolean>('follow', { required: true });
const noteSound = defineModel<boolean>('noteSound', { required: true });
const emit = defineEmits<{
  retry: [];
  seek: [time: number];
  setMuted: [muted: boolean];
  setRate: [rate: PlayerRate];
  setVolume: [volume: number];
  toggle: [];
}>();
const tc = useChartText();

const share = computed(() =>
  props.duration > 0 ? Math.min(1, props.current / props.duration) : 0,
);
const rates = [...playerRates].reverse();
const nextRate = computed(
  () =>
    playerRates[(playerRates.indexOf(props.rate) + 1) % playerRates.length]!,
);

// The position slider: click or drag; arrow keys move 5 seconds.
const track = ref<HTMLElement[]>([]);
let dragging: HTMLElement | null = null;
function timeAt(el: HTMLElement, x: number) {
  const box = el.getBoundingClientRect();
  const inner = box.width - 14;
  const share = Math.min(1, Math.max(0, (x - box.left - 7) / inner));
  return share * props.duration;
}
function onDown(event: PointerEvent) {
  dragging = event.currentTarget as HTMLElement;
  dragging.setPointerCapture(event.pointerId);
  emit('seek', timeAt(dragging, event.clientX));
}
function onMove(event: PointerEvent) {
  if (dragging) emit('seek', timeAt(dragging, event.clientX));
}
function onUp() {
  dragging = null;
}
function onKey(event: KeyboardEvent) {
  const step =
    event.key === 'ArrowRight' ? 5000 : event.key === 'ArrowLeft' ? -5000 : 0;
  if (!step) return;
  event.preventDefault();
  emit('seek', Math.min(props.duration, Math.max(0, props.current + step)));
}
const valueText = computed(
  () => `${formatClock(props.current)} / ${formatClock(props.duration)}`,
);

// Volume slider.
function volumeAt(el: HTMLElement, x: number) {
  const box = el.getBoundingClientRect();
  return Math.min(1, Math.max(0, (x - box.left) / box.width));
}
let volumeDrag: HTMLElement | null = null;
function onVolumeDown(event: PointerEvent) {
  volumeDrag = event.currentTarget as HTMLElement;
  volumeDrag.setPointerCapture(event.pointerId);
  emit('setVolume', volumeAt(volumeDrag, event.clientX));
}
function onVolumeMove(event: PointerEvent) {
  if (volumeDrag) emit('setVolume', volumeAt(volumeDrag, event.clientX));
}
function onVolumeKey(event: KeyboardEvent) {
  const step =
    event.key === 'ArrowRight' || event.key === 'ArrowUp'
      ? 0.1
      : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
        ? -0.1
        : 0;
  if (!step) return;
  event.preventDefault();
  emit('setVolume', Math.min(1, Math.max(0, props.volume + step)));
}
const shownVolume = computed(() => (props.muted ? 0 : props.volume));
</script>

<template>
  <div class="chart-player">
    <!-- One bar; at 640px and below it folds into two rows. -->
    <div class="chart-player__main">
      <button
        v-if="error"
        type="button"
        class="chart-player__button is-error"
        :aria-label="tc('player.reload')"
        @click="emit('retry')"
      >
        <RotateCw :size="18" aria-hidden="true" />
      </button>
      <button
        v-else
        type="button"
        class="chart-player__button"
        :aria-label="playing ? tc('player.pause') : tc('player.play')"
        @click="emit('toggle')"
      >
        <LoaderCircle
          v-if="loading"
          :size="20"
          class="chart-player__spin"
          aria-hidden="true"
        />
        <Pause
          v-else-if="playing"
          :size="18"
          fill="currentColor"
          aria-hidden="true"
        />
        <Play v-else :size="18" fill="currentColor" aria-hidden="true" />
      </button>
      <div class="chart-player__body">
        <div class="chart-player__head">
          <span class="chart-player__title"
            ><b>{{ title }}</b
            >・{{ label }}</span
          >
          <span v-if="error" class="chart-player__status is-error">{{
            tc('player.loadError')
          }}</span>
          <span v-else-if="loading" class="chart-player__status">{{
            tc('player.loading')
          }}</span>
          <span v-else class="chart-player__time"
            ><b>{{ formatClock(current) }}</b> /
            {{ formatClock(duration) }}</span
          >
        </div>
        <div
          ref="track"
          class="chart-player__seek is-wide"
          role="slider"
          tabindex="0"
          :aria-label="tc('player.position')"
          aria-valuemin="0"
          :aria-valuemax="Math.round(duration / 1000)"
          :aria-valuenow="Math.round(current / 1000)"
          :aria-valuetext="valueText"
          :style="{ '--p': share }"
          @pointerdown="onDown"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="onUp"
          @keydown="onKey"
        >
          <span class="chart-player__fill" />
          <span class="chart-player__knob" />
        </div>
      </div>
    </div>
    <div class="chart-player__controls">
      <div
        class="chart-player__seek is-narrow"
        role="slider"
        tabindex="0"
        :aria-label="tc('player.position')"
        aria-valuemin="0"
        :aria-valuemax="Math.round(duration / 1000)"
        :aria-valuenow="Math.round(current / 1000)"
        :aria-valuetext="valueText"
        :style="{ '--p': share }"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @keydown="onKey"
      >
        <span class="chart-player__fill" />
        <span class="chart-player__knob" />
      </div>
      <div
        role="radiogroup"
        :aria-label="tc('player.rate')"
        class="chart-player__rates"
      >
        <button
          v-for="value in rates"
          :key="value"
          type="button"
          role="radio"
          :aria-checked="rate === value"
          @click="emit('setRate', value)"
        >
          {{ value }}×
        </button>
      </div>
      <button
        type="button"
        class="chart-player__rate-cycle"
        :aria-label="tc('player.rateNow', { rate: `${rate}×` })"
        @click="emit('setRate', nextRate)"
      >
        {{ rate }}×
      </button>
      <span class="chart-player__volume">
        <button
          type="button"
          class="chart-player__mute"
          :aria-label="tc('player.volume')"
          :aria-pressed="muted"
          @click="emit('setMuted', !muted)"
        >
          <VolumeX v-if="muted || volume === 0" :size="18" aria-hidden="true" />
          <Volume2 v-else :size="18" aria-hidden="true" />
        </button>
        <span
          class="chart-player__vol"
          role="slider"
          tabindex="0"
          :aria-label="tc('player.volume')"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="Math.round(shownVolume * 100)"
          :style="{ '--v': shownVolume }"
          @pointerdown="onVolumeDown"
          @pointermove="onVolumeMove"
          @pointerup="volumeDrag = null"
          @keydown="onVolumeKey"
          ><span class="chart-player__vol-fill" /><span
            class="chart-player__vol-knob"
        /></span>
      </span>
      <label class="chart-player__follow">
        <input v-model="follow" type="checkbox" />{{ tc('player.follow') }}
      </label>
      <button
        type="button"
        class="chart-player__follow-icon"
        :aria-label="tc('player.follow')"
        :aria-pressed="follow"
        @click="follow = !follow"
      >
        <ArrowDown :size="16" aria-hidden="true" />
      </button>
      <label class="chart-player__follow">
        <input v-model="noteSound" type="checkbox" />{{
          tc('player.noteSound')
        }}
      </label>
      <button
        type="button"
        class="chart-player__follow-icon is-sound"
        :aria-label="tc('player.noteSound')"
        :aria-pressed="noteSound"
        @click="noteSound = !noteSound"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.chart-player {
  position: sticky;
  bottom: 12px;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: color-mix(in srgb, var(--surface) 95%, transparent);
  box-shadow: var(--shadow-2);
  backdrop-filter: blur(8px);
}
/* Between the theme's canvas and surface, as P2MusicDetailDark draws it. */
html[data-theme$='dark'] .chart-player {
  background: color-mix(
    in srgb,
    color-mix(in srgb, var(--surface) 44%, var(--canvas)) 95%,
    transparent
  );
}
.chart-player__main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 14px;
}
.chart-player__button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 0;
  background: var(--action);
  color: var(--on-action);
  cursor: pointer;
  box-shadow: 0 2px 6px color-mix(in srgb, var(--action) 33%, transparent);
}
.chart-player__button.is-error {
  background: var(--surface);
  color: var(--action);
  box-shadow: inset 0 0 0 2px var(--action);
}
.chart-player__spin {
  animation: chart-spin 0.9s linear infinite;
}
@keyframes chart-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .chart-player__spin {
    animation: none;
  }
}
.chart-player__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.chart-player__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted);
}
.chart-player__title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chart-player__head b {
  color: var(--text);
}
.chart-player__time,
.chart-player__status {
  flex: none;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.chart-player__status.is-error {
  color: var(--danger);
  font-weight: 700;
}
.chart-player__seek {
  position: relative;
  height: 6px;
  border-radius: 3px;
  background: var(--skeleton);
  cursor: pointer;
  touch-action: none;
}
.chart-player__seek::before {
  content: '';
  position: absolute;
  inset: -8px 0;
}
.chart-player__fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: calc(var(--p) * 100%);
  border-radius: 3px;
  background: var(--action);
}
.chart-player__knob {
  position: absolute;
  left: calc(7px + (100% - 14px) * var(--p));
  top: 50%;
  width: 14px;
  height: 14px;
  margin: -7px 0 0 -7px;
  border-radius: 50%;
  /* fixed-colour: slider knobs are white in light and dark, as designed. */
  background: #ffffff;
  box-shadow: 0 0 0 2px var(--action);
}
.chart-player__seek:focus-visible,
.chart-player__vol:focus-visible,
.chart-player button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.chart-player__controls {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
}
.chart-player__rates {
  display: inline-flex;
  padding: 2px;
  border-radius: 9px;
  background: var(--surface-sunken);
}
.chart-player__rates button {
  min-height: 28px;
  padding: 0 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.chart-player__rates button[aria-checked='true'] {
  background: var(--surface);
  color: var(--text);
  font-weight: 700;
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 1px 2px #0002;
}
.chart-player__volume {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
}
.chart-player__mute {
  display: inline-flex;
  padding: 2px;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}
.chart-player__vol {
  position: relative;
  width: 72px;
  height: 4px;
  border-radius: 2px;
  background: var(--skeleton);
  cursor: pointer;
  touch-action: none;
}
.chart-player__vol::before {
  content: '';
  position: absolute;
  inset: -8px 0;
}
.chart-player__vol-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: calc(var(--v) * 100%);
  border-radius: 2px;
  background: var(--text-muted);
}
.chart-player__vol-knob {
  position: absolute;
  left: calc(var(--v) * 100%);
  top: 50%;
  width: 12px;
  height: 12px;
  margin: -6px 0 0 -6px;
  border-radius: 50%;
  /* fixed-colour: slider knobs are white in light and dark, as designed. */
  background: #ffffff;
  box-shadow: 0 0 0 1px var(--text-muted);
}
.chart-player__follow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text);
  cursor: pointer;
  white-space: nowrap;
}
.chart-player__follow input {
  margin: 0;
  accent-color: var(--action);
}
.chart-player__seek.is-narrow,
.chart-player__rate-cycle,
.chart-player__follow-icon {
  display: none;
}
@media (max-width: 640px) {
  .chart-player {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    padding: 10px 12px;
  }
  .chart-player__main {
    gap: 10px;
  }
  .chart-player__seek.is-wide,
  .chart-player__rates,
  .chart-player__volume,
  .chart-player__follow {
    display: none;
  }
  .chart-player__controls {
    gap: 10px;
  }
  .chart-player__seek.is-narrow {
    display: block;
    flex: 1;
    min-width: 0;
  }
  .chart-player__rate-cycle,
  .chart-player__follow-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    height: 36px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--surface-sunken);
    font: inherit;
    cursor: pointer;
  }
  .chart-player__rate-cycle {
    min-width: 44px;
    padding: 0 8px;
    color: var(--text);
    font-size: 13px;
    font-weight: 700;
  }
  .chart-player__follow-icon {
    width: 36px;
    color: var(--text-muted);
  }
  .chart-player__follow-icon[aria-pressed='true'] {
    color: var(--action);
  }
  .chart-player__follow-icon.is-sound[aria-pressed='false'] {
    background: transparent;
  }
}
</style>
