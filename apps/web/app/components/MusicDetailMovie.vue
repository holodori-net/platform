<script setup lang="ts">
import { Maximize, Pause, Play, Volume2, VolumeX } from '@lucide/vue';

import { formatClock as clockMs } from '~/utils/music';

/** m:ss for a time in seconds, rounded down. */
const formatClock = (seconds: number) =>
  clockMs(Number.isFinite(seconds) ? Math.max(0, seconds) * 1000 : 0);

/**
 * An in-game movie (P2MusicDetailStates 2). The game's movies have no
 * sound, so the song's audio plays with it through the site's one music
 * player: the audio is the clock, the video follows it (resynced when more
 * than 0.1 s off), and either one buffering holds both. The video loads
 * only once played.
 */
const props = defineProps<{
  /** The song audio's URL. */
  audio: null | string;
  /** Alt text of the poster. */
  label: string;
  /** Song length, seconds. */
  length: number;
  musicId: string;
  owner: string;
  poster: null | string;
  video: null | string;
}>();
const d = useMusicDetailText();
const player = useMusicPlayer();

const started = ref(false);
const videoFailed = ref(false);
const videoWaiting = ref(false);
const videoEl = ref<HTMLVideoElement>();
const box = ref<HTMLElement>();

const mine = computed(
  () =>
    started.value &&
    player.owner.value === props.owner &&
    player.musicId.value === props.musicId,
);
const failed = computed(
  () => videoFailed.value || (mine.value && player.error.value),
);
const loading = computed(
  () =>
    started.value &&
    !failed.value &&
    (videoWaiting.value || (mine.value && player.loading.value)),
);
const playing = computed(() => mine.value && player.playing.value);
const time = computed(() => (mine.value ? player.currentTime.value : 0));
const duration = computed(() =>
  mine.value && player.duration.value > 0
    ? player.duration.value
    : props.length,
);

function start() {
  if (!props.audio || !props.video) {
    videoFailed.value = true;
    started.value = true;
    return;
  }
  started.value = true;
  videoFailed.value = false;
  player.load(props.audio, { musicId: props.musicId, owner: props.owner });
  void player.play({ at: videoEl.value?.currentTime ?? 0 });
}
function toggle() {
  if (!mine.value) return start();
  if (player.playing.value) player.pause();
  else void player.play();
}
function retry() {
  videoFailed.value = false;
  videoWaiting.value = false;
  videoEl.value?.load();
  if (mine.value && player.error.value) player.retry();
  else start();
}

// The video follows the audio.
watch([playing, videoEl], ([now]) => {
  const element = videoEl.value;
  if (!element) return;
  if (now && element.paused) void element.play().catch(() => {});
  else if (!now && !element.paused) element.pause();
});
watch(time, (now) => {
  const element = videoEl.value;
  if (!element || !mine.value) return;
  if (Math.abs(element.currentTime - now) > 0.1) element.currentTime = now;
});
watch(
  () => player.rate.value,
  (rate) => {
    if (videoEl.value) videoEl.value.playbackRate = rate;
  },
);
// Another part of the site took the player: the video stops with it.
watch(mine, (now) => {
  if (!now) videoEl.value?.pause();
});
/** The video stalled: the audio waits for it. */
let resume = false;
function onVideoWaiting() {
  videoWaiting.value = true;
  if (playing.value) {
    resume = true;
    player.pause();
  }
}
function onVideoReady() {
  videoWaiting.value = false;
  if (resume) {
    resume = false;
    void player.play();
  }
}

// --- Seek bar: click or drag, ←/→ by 5 s ---
const track = ref<HTMLElement>();
function seekTo(event: PointerEvent) {
  const rect = track.value!.getBoundingClientRect();
  const share = Math.min(
    1,
    Math.max(0, (event.clientX - rect.left) / rect.width),
  );
  player.seek(share * duration.value);
}
function onSeekDown(event: PointerEvent) {
  if (!mine.value) return;
  track.value!.setPointerCapture(event.pointerId);
  seekTo(event);
}
function onSeekMove(event: PointerEvent) {
  if (track.value?.hasPointerCapture(event.pointerId)) seekTo(event);
}
function onSeekKey(event: KeyboardEvent) {
  const step = { ArrowLeft: -5, ArrowRight: 5 }[event.key];
  if (step === undefined || !mine.value) return;
  event.preventDefault();
  player.seek(Math.min(duration.value, Math.max(0, time.value + step)));
}

// --- Volume ---
const volumeTrack = ref<HTMLElement>();
function volumeTo(event: PointerEvent) {
  const rect = volumeTrack.value!.getBoundingClientRect();
  player.setVolume(
    Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
  );
  if (player.muted.value) player.setMuted(false);
}
function onVolumeDown(event: PointerEvent) {
  volumeTrack.value!.setPointerCapture(event.pointerId);
  volumeTo(event);
}
function onVolumeMove(event: PointerEvent) {
  if (volumeTrack.value?.hasPointerCapture(event.pointerId)) volumeTo(event);
}
function onVolumeKey(event: KeyboardEvent) {
  const step = { ArrowLeft: -0.1, ArrowRight: 0.1 }[event.key];
  if (step === undefined) return;
  event.preventDefault();
  player.setVolume(Math.min(1, Math.max(0, player.volume.value + step)));
}
const volume = computed(() => (player.muted.value ? 0 : player.volume.value));

function fullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else if (box.value?.requestFullscreen) void box.value.requestFullscreen();
  // iPhone Safari has fullscreen only on the video itself.
  else
    (
      videoEl.value as { webkitEnterFullscreen?: () => void } | undefined
    )?.webkitEnterFullscreen?.();
}
onBeforeUnmount(() => {
  if (mine.value && player.playing.value) player.pause();
});
</script>

<template>
  <div ref="box" class="movie">
    <video
      v-if="started && video && !videoFailed"
      ref="videoEl"
      class="movie__video"
      :src="video"
      :poster="poster ?? undefined"
      muted
      playsinline
      preload="auto"
      @waiting="onVideoWaiting"
      @canplay="onVideoReady"
      @playing="onVideoReady"
      @error="videoFailed = true"
      @click="toggle"
    />
    <template v-else-if="poster">
      <img
        :src="poster"
        :alt="label"
        class="movie__poster pic pic--icon"
        :class="{ 'movie__poster--dim': started }"
      />
      <PictureNote v-if="!started" class="movie__note" />
    </template>
    <template v-if="!started">
      <button
        type="button"
        class="movie__big"
        :aria-label="d('media.playMv')"
        @click="start"
      >
        <Play :size="22" fill="currentColor" aria-hidden="true" />
      </button>
      <span class="movie__length">{{ formatClock(length) }}</span>
    </template>
    <span
      v-else-if="failed"
      role="alert"
      class="movie__pill movie__pill--corner"
      >{{ d('media.failed')
      }}<button type="button" class="movie__retry" @click="retry">
        {{ d('retry') }}
      </button></span
    >
    <template v-else>
      <span v-if="loading" role="status" class="movie__pill movie__pill--center"
        ><span class="movie__spin" />{{ d('media.loading') }}</span
      >
      <div
        class="movie__controls"
        role="group"
        :aria-label="d('media.controls')"
      >
        <span
          ref="track"
          class="movie__track"
          role="slider"
          tabindex="0"
          :aria-label="d('media.position')"
          aria-valuemin="0"
          :aria-valuemax="Math.round(duration)"
          :aria-valuenow="Math.round(time)"
          :aria-valuetext="`${formatClock(time)} / ${formatClock(duration)}`"
          @pointerdown="onSeekDown"
          @pointermove="onSeekMove"
          @keydown="onSeekKey"
        >
          <span
            class="movie__fill"
            :style="{ width: `${(time / duration) * 100}%` }"
          />
          <span
            class="movie__knob"
            :style="{ left: `${(time / duration) * 100}%` }"
          />
        </span>
        <div class="movie__row">
          <button
            type="button"
            class="movie__btn"
            :aria-label="playing ? d('media.pause') : d('media.play')"
            @click="toggle"
          >
            <Pause
              v-if="playing"
              :size="18"
              fill="currentColor"
              aria-hidden="true"
            />
            <Play v-else :size="18" fill="currentColor" aria-hidden="true" />
          </button>
          <span class="movie__time"
            >{{ formatClock(time) }} / {{ formatClock(duration) }}</span
          >
          <span class="movie__spacer" />
          <button
            type="button"
            class="movie__btn"
            :aria-label="
              player.muted.value ? d('media.unmute') : d('media.mute')
            "
            :aria-pressed="player.muted.value"
            @click="player.setMuted(!player.muted.value)"
          >
            <VolumeX v-if="player.muted.value" :size="18" aria-hidden="true" />
            <Volume2 v-else :size="18" aria-hidden="true" />
          </button>
          <span
            ref="volumeTrack"
            class="movie__volume"
            role="slider"
            tabindex="0"
            :aria-label="d('media.volume')"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="Math.round(volume * 100)"
            @pointerdown="onVolumeDown"
            @pointermove="onVolumeMove"
            @keydown="onVolumeKey"
          >
            <span
              class="movie__volume-fill"
              :style="{ width: `${volume * 100}%` }"
            />
          </span>
          <button
            type="button"
            class="movie__btn"
            :aria-label="d('media.fullscreen')"
            @click="fullscreen"
          >
            <Maximize :size="18" aria-hidden="true" />
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.movie {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 14px;
  overflow: hidden;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: #000;
}
.movie:fullscreen {
  border-radius: 0;
}
.movie__video,
.movie__poster {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.movie:fullscreen .movie__video {
  object-fit: contain;
}
.movie__poster {
  opacity: 0.92;
}
.movie__poster--dim {
  opacity: 0.85;
}
/* The hint and the failure sign are not dimmed on the black. */
html[data-pictures] .movie__poster:not([data-loaded]) {
  opacity: 1;
}
/* Below the play button. */
.movie .movie__note {
  top: 110px;
}
.movie__big {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border: 0;
  border-radius: 999px;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: #000000a6;
  color: #fff;
  cursor: pointer;
}
.movie__length {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding: 2px 8px;
  border-radius: 6px;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: #000000a6;
  color: #fff;
  font-size: 12px;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
}
.movie__pill {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-radius: 999px;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: #000000a6;
  color: #fff;
}
.movie__pill--center {
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  min-height: 40px;
  padding: 0 14px;
  font-size: 13px;
}
.movie__pill--corner {
  left: 8px;
  bottom: 8px;
  min-height: 32px;
  padding: 0 6px 0 10px;
  font-size: 12px;
}
.movie__retry {
  min-height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-brand);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.movie__spin {
  flex: none;
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: movie-spin 0.8s linear infinite;
}
@keyframes movie-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .movie__spin {
    animation: none;
  }
}
.movie__controls {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 24px 8px 6px;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: linear-gradient(transparent, #000000b3);
  color: #fff;
}
.movie__track {
  position: relative;
  display: block;
  height: 4px;
  margin: 6px 6px;
  border-radius: 99px;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: #ffffff4d;
  cursor: pointer;
  touch-action: none;
}
/* A taller hit area than the 4px line. */
.movie__track::before {
  content: '';
  position: absolute;
  inset: -8px 0;
}
.movie__fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 99px;
  background: var(--action);
}
.movie__knob {
  position: absolute;
  top: 50%;
  width: 12px;
  height: 12px;
  margin: -6px 0 0 -6px;
  border-radius: 99px;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: #fff;
  box-shadow: 0 1px 3px #0006;
}
.movie__row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.movie__btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  /* fixed-colour: drawn over the video, the same in every theme. */
  color: #fff;
  cursor: pointer;
}
.movie__time {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.movie__spacer {
  flex: 1;
}
.movie__volume {
  position: relative;
  flex: none;
  display: block;
  width: 64px;
  height: 4px;
  margin-right: 6px;
  border-radius: 99px;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: #ffffff4d;
  cursor: pointer;
  touch-action: none;
}
.movie__volume::before {
  content: '';
  position: absolute;
  inset: -10px 0;
}
.movie__volume-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 99px;
  /* fixed-colour: drawn over the video, the same in every theme. */
  background: #fff;
}
.movie button:focus-visible,
.movie__track:focus-visible,
.movie__volume:focus-visible {
  /* fixed-colour: drawn over the video, the same in every theme. */
  outline: 2px solid #fff;
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .movie__volume {
    display: none;
  }
}
</style>
