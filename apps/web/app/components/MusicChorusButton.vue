<script setup lang="ts">
/**
 * The 試聽副歌 button on a list card's jacket (P2MusicStates 2): a glass
 * circle at rest; solid brand while loading (a spinning arc) and playing
 * (pause icon and a progress ring hugging the button); white with a "!"
 * when the audio fails, where a click retries. One song plays at a time
 * (the site's one player): starting another song resets this one.
 */
const props = defineProps<{
  /** Stored path of the song audio. */
  audio: string;
  chorus: null | { end: number; start: number };
  /** Length of the song in seconds, for a song without a chorus range. */
  length: number;
  musicId: string;
  title: string;
}>();
const text = useMusicText();
const asset = useAssetUrl();
const player = useMusicPlayer();

const range = computed(() => {
  const start = (props.chorus?.start ?? 0) / 1000;
  const end = props.chorus
    ? props.chorus.end / 1000
    : Math.min(30, props.length);
  return { end, start };
});
const src = computed(() => asset(props.audio));
const current = computed(
  () =>
    player.musicId.value === props.musicId &&
    player.owner.value === 'chorus' &&
    player.src.value === src.value,
);
const state = computed(() => {
  if (!current.value) return 'idle';
  if (player.error.value) return 'error';
  if (player.playing.value) return player.loading.value ? 'loading' : 'playing';
  return 'idle';
});
/** 0–1 through the chorus. */
const progress = computed(() => {
  const { end, start } = range.value;
  if (!current.value || end <= start) return 0;
  return Math.min(
    1,
    Math.max(0, (player.currentTime.value - start) / (end - start)),
  );
});
const label = computed(() =>
  state.value === 'error'
    ? `${text('play.error')}：${props.title}`
    : state.value === 'idle'
      ? text('play.start', { title: props.title })
      : text('play.pause', { title: props.title }),
);

function onClick(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
  if (!src.value) return;
  const { end, start } = range.value;
  if (state.value === 'error') {
    void player.retry();
    return;
  }
  if (state.value !== 'idle') {
    player.pause();
    return;
  }
  // A chorus paused part way goes on from there; anything else starts over.
  const at = player.currentTime.value;
  const resume = current.value && at > start && at < end - 0.25;
  player.load(src.value, { musicId: props.musicId, owner: 'chorus' });
  void player.play({ at: resume ? undefined : start, end });
}

// The ring: radius 21.75 around a 40px button, drawn in a 54px box.
const circumference = 2 * Math.PI * 21.75;
</script>

<template>
  <button
    type="button"
    class="chorus-button"
    :class="`chorus-button--${state}`"
    :aria-label="label"
    :title="state === 'error' ? text('play.error') : undefined"
    :aria-pressed="state === 'playing' || state === 'loading'"
    :aria-busy="state === 'loading' || undefined"
    @click="onClick"
  >
    <svg
      v-if="state === 'playing'"
      class="chorus-button__ring"
      width="54"
      height="54"
      viewBox="0 0 54 54"
      aria-hidden="true"
    >
      <!-- fixed-colour: drawn over the song jacket, the same in every theme. -->
      <circle
        cx="27"
        cy="27"
        r="21.75"
        fill="none"
        stroke="#fff"
        stroke-opacity=".9"
        stroke-width="3.5"
      />
      <circle
        cx="27"
        cy="27"
        r="21.75"
        fill="none"
        stroke="var(--action)"
        stroke-width="3.5"
        stroke-linecap="round"
        :stroke-dasharray="`${progress * circumference} ${circumference}`"
      />
    </svg>
    <svg
      v-if="state === 'idle'"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      style="margin-left: 2px"
    >
      <path d="M8 5v14l11-7z" />
    </svg>
    <svg
      v-else-if="state === 'playing'"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
    </svg>
    <svg
      v-else-if="state === 'loading'"
      class="chorus-button__spin"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.6"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
    <svg
      v-else
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M12 7v6" />
      <path d="M12 17h.01" />
    </svg>
  </button>
</template>

<style scoped>
.chorus-button {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  background: var(--action);
  /* fixed-colour: drawn over the song jacket, the same in every theme. */
  color: #fff;
  box-shadow: 0 2px 8px #00000040;
}
.chorus-button--idle {
  /* fixed-colour: drawn over the song jacket, the same in every theme. */
  background: #00000038;
  color: #ffffffe6;
  box-shadow: 0 0 0 1px #ffffff59;
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}
@media (hover: hover) {
  .chorus-button--idle:hover {
    /* fixed-colour: drawn over the song jacket, the same in every theme. */
    background: #00000059;
  }
}
.chorus-button--error {
  /* fixed-colour: drawn over the song jacket, the same in every theme. */
  background: #fff;
  color: var(--action);
  box-shadow:
    0 0 0 2px var(--action),
    0 2px 8px #00000040;
}
.chorus-button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 3px;
}
.chorus-button__ring {
  position: absolute;
  top: -7px;
  left: -7px;
  transform: rotate(-90deg);
  pointer-events: none;
}
.chorus-button__spin {
  animation: chorus-spin 0.8s linear infinite;
}
@keyframes chorus-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .chorus-button__spin {
    animation: none;
  }
}
</style>
