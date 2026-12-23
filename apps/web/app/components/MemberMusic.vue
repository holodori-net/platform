<script setup lang="ts">
import { Pause, Play, RotateCcw } from '@lucide/vue';

import { formatClock } from '~/utils/music';

/**
 * The music of the member's profile in the game (P8MemberVoice 1, states
 * P8MemberAssetStates 3), through the site's one music player. A spoken line
 * played meanwhile pauses it; it goes on from there on the next press.
 */
const props = defineProps<{ src: string }>();
const m = useMemberText();
const player = useMusicPlayer();

const OWNER = 'member-bgm';
const mine = computed(
  () => player.owner.value === OWNER && player.src.value === props.src,
);
const playing = computed(() => mine.value && player.playing.value);
const loading = computed(() => mine.value && player.loading.value);
const failed = computed(() => mine.value && player.error.value);
const shown = useShownState(() => {
  if (failed.value) return 'failed';
  if (loading.value) return 'loading';
  return playing.value ? 'playing' : 'idle';
});

/** Where the music was when something else took the player (s). */
const at = ref(0);
watch(
  () => (mine.value ? player.currentTime.value : null),
  (now) => {
    if (now !== null) at.value = now;
  },
);

// The length shows before the first press: only the file's head is read.
const length = ref(0);
let head: HTMLAudioElement | null = null;
onMounted(() => {
  head = new Audio();
  head.preload = 'metadata';
  head.addEventListener('loadedmetadata', () => {
    if (head && Number.isFinite(head.duration)) length.value = head.duration;
  });
  head.src = props.src;
});
onBeforeUnmount(() => {
  head?.removeAttribute('src');
  head = null;
});
const duration = computed(() =>
  mine.value && player.duration.value > 0
    ? player.duration.value
    : length.value,
);

const action = computed(() =>
  failed.value
    ? 'music.retry'
    : loading.value
      ? 'music.loading'
      : playing.value
        ? 'music.pause'
        : 'music.play',
);
function toggle() {
  if (playing.value || loading.value) return player.pause();
  if (failed.value) return void player.retry();
  const ended = duration.value > 0 && at.value >= duration.value - 0.25;
  const from = ended ? 0 : at.value;
  player.load(props.src, { owner: OWNER });
  player.setMuted(false);
  void player.play({ at: from });
}

const position = (seconds: number) => formatClock(seconds * 1000);
const percent = computed(() =>
  duration.value > 0 ? Math.min(100, (at.value / duration.value) * 100) : 0,
);
function seek(seconds: number) {
  const to = Math.min(duration.value, Math.max(0, seconds));
  at.value = to;
  if (mine.value) player.seek(to);
}
function onInput(event: Event) {
  seek(Number((event.target as HTMLInputElement).value));
}
/** Arrow keys move by 5 seconds; the slider itself steps finer. */
function onKey(event: KeyboardEvent) {
  const by = { ArrowDown: -5, ArrowLeft: -5, ArrowRight: 5, ArrowUp: 5 }[
    event.key
  ];
  if (!by) return;
  event.preventDefault();
  seek(at.value + by);
}
</script>

<template>
  <section class="member-music" :aria-label="m('music.title')">
    <h2>{{ m('music.title') }}</h2>
    <div class="member-music__bar">
      <button
        type="button"
        class="member-music__play"
        :aria-label="m(action, { name: m('music.title') })"
        :aria-busy="loading || undefined"
        @click="toggle"
      >
        <span v-if="shown === 'loading'" class="spin" aria-hidden="true" />
        <RotateCcw
          v-else-if="shown === 'failed'"
          :size="20"
          aria-hidden="true"
        />
        <Pause
          v-else-if="shown === 'playing'"
          :size="20"
          fill="currentColor"
          aria-hidden="true"
        />
        <Play v-else :size="20" fill="currentColor" aria-hidden="true" />
      </button>
      <span class="member-music__time"
        ><b>{{ position(at) }}</b> /
        {{ duration ? position(duration) : '–:––' }}</span
      >
      <input
        type="range"
        class="member-music__slider"
        min="0"
        step="0.1"
        :max="duration || 1"
        :value="at"
        :disabled="!duration"
        :style="{ '--at': `${percent}%` }"
        :aria-label="m('music.position')"
        :aria-valuetext="`${position(at)} / ${position(duration)}`"
        @input="onInput"
        @keydown="onKey"
      />
      <span v-if="failed" role="status" class="member-music__time">{{
        m('music.failed')
      }}</span>
    </div>
  </section>
</template>

<style scoped>
.member-music {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.member-music h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.member-music__bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}
.member-music__play {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  padding: 0;
  border: 0;
  border-radius: 99px;
  background: var(--action);
  color: var(--on-action);
  cursor: pointer;
}
@media (hover: hover) {
  .member-music__play:hover {
    background: var(--action-hover);
  }
}
.member-music__play:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.member-music__play .spin {
  width: 20px;
  height: 20px;
}
.member-music__time {
  flex: none;
  font-size: 13px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.member-music__time b {
  color: var(--text);
}
/* A 6px track in a 24px target; the part played is filled. */
.member-music__slider {
  --track: linear-gradient(
    to right,
    var(--action) var(--at),
    var(--border) var(--at)
  );
  flex: 1;
  min-width: 0;
  height: 24px;
  margin: 0;
  background: transparent;
  appearance: none;
  cursor: pointer;
}
.member-music__slider:disabled {
  cursor: default;
}
.member-music__slider::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 3px;
  background: var(--track);
}
.member-music__slider::-moz-range-track {
  height: 6px;
  border-radius: 3px;
  background: var(--track);
}
.member-music__slider::-webkit-slider-thumb {
  appearance: none;
  box-sizing: border-box;
  width: 18px;
  height: 18px;
  margin-top: -6px;
  border: 2px solid var(--action);
  border-radius: 99px;
  background: var(--surface);
}
.member-music__slider::-moz-range-thumb {
  box-sizing: border-box;
  width: 18px;
  height: 18px;
  border: 2px solid var(--action);
  border-radius: 99px;
  background: var(--surface);
}
.member-music__slider:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 6px;
}
@container (max-width: 760px) {
  .member-music__bar {
    flex-wrap: wrap;
    gap: 12px 14px;
  }
  .member-music__slider {
    order: 1;
    flex: 1 1 100%;
  }
}
</style>
