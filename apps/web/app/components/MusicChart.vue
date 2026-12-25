<script setup lang="ts">
import {
  type ChartPreviewData,
  type ChartShow,
  chartColumns,
  chartModel,
  chartPresence,
  parseChartShow,
  showAll,
  TRACK_HEIGHT,
} from '~/utils/chart-layout';
import { useAssetUrl } from '~/utils/game-assets';
import {
  type Difficulty,
  difficultyChip,
  difficultyName,
  formatClock,
  type MusicItem,
} from '~/utils/music';
import type { PlayerRate } from '~/utils/music-player';
import { NoteSoundEngine, noteSoundPlan } from '~/utils/note-sounds';
import { ShownPosition } from '~/utils/song-clock';

/**
 * The chart preview of the music detail page (P2MusicDetail 7, 11, 12):
 * the display toggles, the chart columns, the playback bar and the BPM and
 * scroll speed strip. The chart loads in the browser only: it is large and
 * nothing in it matters to search engines or link previews.
 */
const props = defineProps<{ music: MusicItem }>();
const difficulty = defineModel<Difficulty>('difficulty', { required: true });
const tc = useChartText();

const SHOW_KEY = 'hd-chart-show';
const show = ref<ChartShow>(showAll());
onMounted(() => {
  try {
    const stored = localStorage.getItem(SHOW_KEY);
    if (stored) show.value = parseChartShow(JSON.parse(stored));
  } catch {
    // A broken or blocked store keeps everything on.
  }
});
watch(
  show,
  (value) => {
    try {
      localStorage.setItem(SHOW_KEY, JSON.stringify(value));
    } catch {
      // Not saved; the toggles still work on this page.
    }
  },
  { deep: true },
);

const base = apiBase();
const {
  data: chart,
  error,
  refresh,
  status,
} = useAsyncData(
  () => `music-chart:${props.music.id}:${difficulty.value}`,
  () =>
    $fetch<ChartPreviewData>(
      `/music/${props.music.id}/charts/${difficulty.value}`,
      { baseURL: base, retry: 1 },
    ),
  { lazy: true, server: false, watch: [difficulty] },
);
const model = computed(() => (chart.value ? chartModel(chart.value) : null));
const present = computed(() =>
  model.value ? chartPresence(model.value) : null,
);
/** Kept while the difficulty changes; a new visit starts at 100%. */
const zoom = ref(1);
const columns = computed(() =>
  model.value
    ? chartColumns(model.value, show.value, TRACK_HEIGHT * zoom.value)
    : [],
);
const level = computed(() => props.music.difficulties[difficulty.value].level);
const total = computed(() =>
  Math.max(props.music.length * 1000, model.value?.lastNote ?? 0),
);
const loading = computed(
  () => !model.value && !error.value && status.value !== 'error',
);
const failed = computed(() => !model.value && !!error.value);

// The site's one player: the chart plays the song from where it is asked.
const player = useMusicPlayer();
const assetUrl = useAssetUrl();
const src = computed(() => assetUrl(props.music.audio));
const current = computed(() => !!src.value && player.src.value === src.value);
/**
 * The playback position in ms, moved on every frame while playing: the
 * player's state follows `timeupdate` (a few times a second), which made
 * the playhead and progress bar move in steps.
 */
const smoothMs = ref(0);
const shown = new ShownPosition();
let frame = 0;
function tick() {
  smoothMs.value =
    shown.tick(performance.now() / 1000, player.position(), player.rate.value) *
    1000;
  frame = requestAnimationFrame(tick);
}
function stopTicking() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}
/** The position is about to jump: the playhead and hit sounds jump too. */
function jump() {
  shown.reset();
  sounds?.stop();
}
watch(
  () => [current.value, player.playing.value, player.loading.value] as const,
  ([isCurrent, playing, loading]) => {
    stopTicking();
    shown.reset();
    if (import.meta.client && isCurrent && playing && !loading) tick();
  },
);
onBeforeUnmount(stopTicking);
const ticking = computed(
  () => current.value && player.playing.value && !player.loading.value,
);
const playMs = computed(() =>
  current.value
    ? ticking.value
      ? smoothMs.value
      : player.currentTime.value * 1000
    : null,
);

// Hit sounds (音符效果音): on by default like follow, the choice kept in the
// browser. The clips load with the song on the first play while it is on.
const SOUND_KEY = 'hd-chart-se';
const noteSound = ref(true);
let sounds: NoteSoundEngine | null = null;
/** The audio context the song plays in, where the browser supports it. */
let context: AudioContext | null = null;
function soundEngine() {
  if (!sounds && import.meta.client) {
    sounds = new NoteSoundEngine((path) => assetUrl(path) ?? path);
    if (model.value) sounds.setPlan(noteSoundPlan(model.value));
    sounds.setVolume(player.muted.value ? 0 : player.volume.value);
  }
  return sounds;
}
onMounted(() => {
  try {
    const stored = localStorage.getItem(SOUND_KEY);
    if (stored !== null) noteSound.value = stored === '1';
  } catch {
    // On when the store is blocked.
  }
});
watch(noteSound, (on) => {
  try {
    localStorage.setItem(SOUND_KEY, on ? '1' : '0');
  } catch {
    // Not saved; the switch still works on this page.
  }
  // Turned on while the song plays: load now (a click allows audio).
  if (on && current.value && player.playing.value) unlockSounds();
  else if (!on) sounds?.stop();
});
watch(model, (value) => {
  if (value) sounds?.setPlan(noteSoundPlan(value));
});
watch(
  () => (player.muted.value ? 0 : player.volume.value),
  (volume) => sounds?.setVolume(volume),
);
watch(playMs, (ms) => {
  if (!sounds) return;
  if (
    noteSound.value &&
    ticking.value &&
    ms !== null &&
    player.owner.value === 'chart'
  )
    sounds.update(
      ms,
      player.rate.value,
      context ? (at) => player.contextTime(at / 1000) : undefined,
    );
  else sounds.stop();
});
onBeforeUnmount(() => sounds?.dispose());
/**
 * Lets the hit sounds start: browsers allow audio only after a click. The
 * song shares their audio context, so both reach the ear together.
 */
function unlockSounds() {
  context = player.route();
  if (noteSound.value) void soundEngine()?.load(context);
}

function take() {
  unlockSounds();
  if (!src.value) return false;
  player.load(src.value, { musicId: props.music.id, owner: 'chart' });
  return true;
}
function seek(ms: number) {
  if (!take()) return;
  follow.value = true;
  track.value?.showPlayhead();
  jump();
  void player.play({ at: ms / 1000 });
}
function toggle() {
  if (!current.value) {
    if (!take()) return;
    track.value?.showPlayhead();
    void player.play({ at: 0 });
    return;
  }
  if (player.owner.value !== 'chart') take();
  if (player.playing.value) {
    player.pause();
    return;
  }
  track.value?.showPlayhead();
  void player.play();
}
function barSeek(ms: number) {
  if (!take()) return;
  jump();
  if (player.playing.value) void player.play({ at: ms / 1000 });
  else player.seek(ms / 1000);
}

function setRate(rate: PlayerRate) {
  jump();
  player.setRate(rate);
}

/** Played from here, not as the chorus preview at the top of the page. */
const chartPlays = computed(
  () => current.value && player.owner.value === 'chart',
);
const follow = ref(true);
const hover = ref<null | number>(null);
const view = ref<[number, number]>([0, 0]);
const track = ref<null | {
  resetZoom: () => void;
  scrollToTime: (time: number) => void;
  showPlayhead: () => void;
  zoomBy: (direction: -1 | 1) => void;
}>(null);
const bar = ref<null | { $el: HTMLElement }>(null);
/** Dragging in the strip looks elsewhere, so the following ends. */
function look(time: number) {
  if (current.value && player.playing.value) follow.value = false;
  track.value?.scrollToTime(time);
}
/** Moved the page by hand after a pause: reading something else. */
const away = ref(false);
watch(player.playing, (on) => {
  if (on) away.value = false;
});
function onUserScroll() {
  if (player.playing.value) follow.value = false;
  else away.value = true;
}
/**
 * While following, the page swings with the playhead; the bar stays at the
 * bottom of the screen even when its own place is higher up. A pause leaves it
 * there, so its buttons never move from under a finger, until the page is
 * moved by hand.
 */
const pinned = computed(() => follow.value && chartPlays.value && !away.value);
const pinTop = computed(() =>
  pinned.value && bar.value
    ? `calc(100dvh - 12px - ${bar.value.$el.offsetHeight}px)`
    : undefined,
);
/** The follow switch: turning it on goes back to the playhead. */
function setFollow(on: boolean) {
  follow.value = on;
  if (on && current.value && player.playing.value) track.value?.showPlayhead();
}
watch(difficulty, () => {
  hover.value = null;
});

// Space plays and pauses while the chart is on screen and nothing that
// takes keys has focus.
const root = ref<HTMLElement | null>(null);
let visible = false;
let observer: IntersectionObserver | null = null;
function onKey(event: KeyboardEvent) {
  if (event.key !== ' ' || !visible || event.repeat) return;
  const target = event.target as HTMLElement | null;
  if (
    target?.closest(
      'input, textarea, select, button, a, [contenteditable], [role="slider"], [role="dialog"]',
    )
  )
    return;
  event.preventDefault();
  toggle();
}
onMounted(() => {
  window.addEventListener('keydown', onKey);
  if (root.value) {
    observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
    });
    observer.observe(root.value);
  }
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  observer?.disconnect();
});

// Saving the whole chart as a PNG (P2MusicChartDownload).
const saving = ref<'error' | 'idle' | 'saving'>('idle');
const { data: meta } = useNuxtData<{ builtAt?: string }>('meta');
const { site } = useSite();
const siteIcon = useSiteIcon();
async function save() {
  if (!model.value || saving.value === 'saving') return;
  saving.value = 'saving';
  try {
    const { pageChartImageColors, saveChartImage } =
      await import('~/utils/chart-image');
    await saveChartImage({
      builtAt: meta.value?.builtAt ?? null,
      colors: pageChartImageColors(),
      difficulty: difficulty.value,
      jacket: assetUrl(props.music.images.jacket),
      locale: site.value,
      logo: siteIcon.icons.value.logo,
      model: model.value,
      music: props.music,
      show: show.value,
    });
    saving.value = 'idle';
  } catch {
    saving.value = 'error';
  }
}
watch(difficulty, () => {
  if (saving.value === 'error') saving.value = 'idle';
});
</script>

<template>
  <div ref="root" class="music-chart" :class="{ 'is-pinned': pinned }">
    <div class="music-chart__head">
      <h3>{{ tc('chart.title') }}</h3>
      <span class="music-chart__diff" :style="difficultyChip(difficulty)">
        <span class="music-chart__diff-name">{{
          difficultyName(difficulty)
        }}</span>
        <span class="music-chart__diff-level">{{ level }}</span>
      </span>
      <span v-if="model" class="music-chart__hint">{{
        tc('chart.hint', { length: formatClock(model.lastNote) })
      }}</span>
    </div>

    <MusicChartToggles v-model="show" :present="present">
      <div class="music-chart__save">
        <button
          type="button"
          class="music-chart__save-button"
          :disabled="!model || saving === 'saving'"
          @click="save"
        >
          <span v-if="saving === 'saving'" class="spin" aria-hidden="true" />
          <svg
            v-else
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
            <path d="M12 15V3" />
            <path d="m7 10 5 5 5-5" />
            <path d="M5 21h14" />
          </svg>
          {{ saving === 'saving' ? tc('save.saving') : tc('save.button') }}
        </button>
        <span
          v-if="saving === 'error'"
          class="music-chart__save-error"
          role="alert"
        >
          {{ tc('save.failed') }}
          <button type="button" @click="save">{{ tc('save.retry') }}</button>
        </span>
      </div>
    </MusicChartToggles>

    <div v-if="failed" class="music-chart__error" role="alert">
      <b>{{ tc('chart.error') }}</b>
      <button type="button" @click="refresh()">{{ tc('save.retry') }}</button>
    </div>
    <div
      v-else-if="loading || !model"
      class="music-chart__loading"
      aria-busy="true"
    >
      <p class="hd-sr" role="status">{{ tc('chart.loading') }}</p>
      <div class="music-chart__sk-columns" aria-hidden="true">
        <span v-for="i in 8" :key="i" class="sk music-chart__sk-column" />
      </div>
      <span class="sk music-chart__sk-bar" aria-hidden="true" />
    </div>
    <div v-else class="music-chart__chart">
      <MusicChartZoom
        :zoom="zoom"
        @step="track?.zoomBy($event)"
        @reset="track?.resetZoom()"
      />
      <MusicChartTrack
        ref="track"
        v-model:zoom="zoom"
        :label="
          tc('chart.aria', {
            combo: music.difficulties[difficulty].notes,
            difficulty: difficultyName(difficulty),
            measures: model.measures.length,
            title: music.title,
          })
        "
        :bar="bar?.$el ?? null"
        :columns="columns"
        :follow="follow && chartPlays"
        :hover-time="hover"
        :model="model"
        :play-time="playMs"
        :playing="current && player.playing.value"
        :show="show"
        @hover="hover = $event"
        @seek="seek"
        @user-scroll="onUserScroll"
        @view="view = $event"
      />
    </div>

    <MusicChartPlayer
      v-if="src"
      ref="bar"
      :follow="follow"
      v-model:note-sound="noteSound"
      class="music-chart__player"
      :style="{ top: pinTop }"
      :current="playMs ?? 0"
      :duration="
        current && player.duration.value
          ? player.duration.value * 1000
          : music.length * 1000
      "
      :error="current && player.error.value"
      :label="`${difficultyName(difficulty)} ${level}`"
      :loading="current && player.loading.value"
      :muted="player.muted.value"
      :playing="current && player.playing.value"
      :rate="player.rate.value as PlayerRate"
      :title="music.title"
      :volume="player.volume.value"
      @retry="player.retry()"
      @seek="barSeek"
      @set-muted="player.setMuted($event)"
      @set-rate="setRate"
      @set-volume="player.setVolume($event)"
      @toggle="toggle"
      @update:follow="setFollow"
    />

    <MusicChartSpeed
      v-if="model"
      :bpm="music.bpm"
      :difficulty="difficulty"
      :hover-time="hover"
      :model="model"
      :play-time="playMs"
      :total="total"
      :view="view"
      @hover="hover = $event"
      @scroll="look"
      @seek="seek"
    />
  </div>
</template>

<style scoped>
.music-chart {
  position: relative;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 10px;
}
/*
 * Room for the bar while it stays at the bottom of the screen: what half a
 * screen needs below the strip. Not a padding, a sticky element stays out of
 * its parent's padding. The rest of the page moves up over it, so no gap shows.
 */
.music-chart.is-pinned {
  --room: max(10px, 50dvh - 240px);
  margin-bottom: calc(-1 * var(--room));
  pointer-events: none;
}
.music-chart.is-pinned > * {
  pointer-events: auto;
}
.music-chart.is-pinned::after {
  content: '';
  height: calc(var(--room) - 10px);
}
.music-chart__chart {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.music-chart__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.music-chart__head h3 {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
}
.music-chart__diff {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px;
  border-radius: 7px;
  font-weight: 700;
}
.music-chart__diff-name {
  font-size: 10px;
  letter-spacing: 0.06em;
}
.music-chart__diff-level {
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.music-chart__hint {
  font-size: 13px;
  color: var(--text-muted);
}
.music-chart__save {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.music-chart__save-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  border: 1px solid var(--border-control);
  background: var(--surface);
  color: var(--text-brand);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.music-chart__save-button:disabled {
  cursor: default;
  opacity: 0.6;
}
.music-chart__save-error {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--danger);
}
.music-chart__save-error button {
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.music-chart__error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 260px;
  border-radius: 12px;
  /* fixed-colour: the chart is drawn on a dark stage in every theme. */
  background: #1f1a1c;
  color: #f4eff0;
  text-align: center;
}
.music-chart__error b {
  font-size: 14px;
}
.music-chart__error button {
  min-height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  /* fixed-colour: the chart is drawn on a dark stage in every theme. */
  border: 1px solid #ffffff55;
  background: transparent;
  color: #fff;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.music-chart__loading {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.music-chart__sk-columns {
  display: flex;
  gap: 4px;
  padding: 4px 0 8px;
  overflow: hidden;
}
.music-chart__sk-column {
  flex: none;
  width: 96px;
  height: 650px;
  margin: 0 20px 0 28px;
}
.music-chart__sk-bar {
  height: 62px;
  border-radius: 14px;
}
.music-chart__player {
  position: sticky;
  bottom: 12px;
  z-index: 5;
}
</style>
