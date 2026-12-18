<script setup lang="ts">
import { Pause, Play } from '@lucide/vue';

import { formatClock } from '~/utils/music';

/**
 * 試聽副歌 (P2MusicDetail 2, states P2MusicDetailStates 1): plays the
 * song's chorus range through the site's one music player, with its own
 * progress inside the range.
 */
const props = defineProps<{
  audio: string;
  /** The chorus range, ms. */
  chorus: { end: number; start: number };
  musicId: string;
}>();
const d = useMusicDetailText();
const player = useMusicPlayer();

const OWNER = 'chorus';
const mine = computed(
  () =>
    player.owner.value === OWNER &&
    player.musicId.value === props.musicId &&
    player.src.value === props.audio,
);
const playing = computed(() => mine.value && player.playing.value);
const loading = computed(() => mine.value && player.loading.value);
const failed = computed(() => mine.value && player.error.value);
const span = computed(() => props.chorus.end - props.chorus.start);
const elapsed = computed(() => {
  if (!mine.value) return 0;
  const at = player.currentTime.value * 1000 - props.chorus.start;
  return Math.min(span.value, Math.max(0, at));
});

function toggle() {
  if (playing.value) return player.pause();
  if (failed.value) return player.retry();
  player.load(props.audio, { musicId: props.musicId, owner: OWNER });
  // Start over unless paused inside the range.
  const inside =
    mine.value && elapsed.value > 0 && elapsed.value < span.value - 250;
  void player.play({
    at: inside ? undefined : props.chorus.start / 1000,
    end: props.chorus.end / 1000,
  });
}
function retry() {
  player.load(props.audio, { musicId: props.musicId, owner: OWNER });
  player.retry();
}
</script>

<template>
  <div class="chorus" :class="{ 'chorus--failed': failed }">
    <button
      type="button"
      class="chorus__play"
      :aria-label="playing ? d('chorus.pause') : d('chorus.label')"
      :aria-pressed="playing"
      @click="toggle"
    >
      <span v-if="loading" class="chorus__spin" aria-hidden="true" />
      <Pause
        v-else-if="playing"
        :size="22"
        fill="currentColor"
        aria-hidden="true"
      />
      <Play v-else :size="22" fill="currentColor" aria-hidden="true" />
    </button>
    <div class="chorus__body">
      <span class="chorus__title" :role="failed ? 'alert' : undefined">
        <b>{{ d('chorus.label') }}</b>
        <span v-if="failed" class="chorus__muted"
          >{{ d('chorus.failed')
          }}<button type="button" class="chorus__retry" @click="retry">
            {{ d('retry') }}
          </button></span
        >
        <span v-else-if="loading" class="chorus__muted">{{
          d('chorus.loading')
        }}</span>
        <span v-else class="chorus__muted"
          >{{ formatClock(chorus.start) }}–{{ formatClock(chorus.end) }}</span
        >
      </span>
      <span class="chorus__track"
        ><span
          class="chorus__fill"
          :style="{ width: `${(elapsed / span) * 100}%` }"
      /></span>
    </div>
    <span class="chorus__time"
      >{{ failed ? '—' : formatClock(elapsed) }} / {{ formatClock(span) }}</span
    >
  </div>
</template>

<style scoped>
.chorus {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
}
.chorus__play {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 999px;
  background: var(--action);
  color: var(--on-action);
  cursor: pointer;
}
@media (hover: hover) {
  .chorus__play:hover {
    background: var(--action-hover);
  }
}
.chorus__play:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.chorus--failed .chorus__play {
  background: var(--border-control);
}
.chorus__spin {
  width: 18px;
  height: 18px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: chorus-spin 0.8s linear infinite;
}
@keyframes chorus-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .chorus__spin {
    animation: none;
  }
}
.chorus__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.chorus__title {
  font-size: 13px;
  line-height: 20px;
  color: var(--text);
}
.chorus__muted {
  margin-left: 0.6em;
  color: var(--text-muted);
}
.chorus__retry {
  padding: 0;
  border: 0;
  background: none;
  color: var(--text-brand);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.chorus__track {
  position: relative;
  display: block;
  height: 4px;
  border-radius: 99px;
  background: var(--surface-sunken);
}
.chorus__fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 99px;
  background: var(--action);
}
.chorus__time {
  flex: none;
  font-size: 12px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
</style>
