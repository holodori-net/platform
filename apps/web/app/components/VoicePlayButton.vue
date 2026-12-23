<script setup lang="ts">
import { Play, RotateCcw, Square } from '@lucide/vue';

import type { VoiceState } from '~/composables/useVoicePlayer';

/** The round button of a spoken line: plays, stops, or tries again. */
const props = defineProps<{ name: string; state: VoiceState }>();
const { t } = useSite();

const action = computed(
  () =>
    (
      ({
        failed: 'voice.retry',
        idle: 'voice.play',
        loading: 'voice.loading',
        playing: 'voice.stop',
      }) as const
    )[props.state],
);
</script>

<template>
  <button
    type="button"
    class="voice-button"
    :class="{ 'voice-button--on': state === 'playing' }"
    :aria-label="t(action, { name: name })"
    :aria-pressed="state === 'playing'"
    :aria-busy="state === 'loading' || undefined"
  >
    <span v-if="state === 'loading'" class="spin" aria-hidden="true" />
    <Square
      v-else-if="state === 'playing'"
      :size="16"
      fill="currentColor"
      aria-hidden="true"
    />
    <RotateCcw v-else-if="state === 'failed'" :size="18" aria-hidden="true" />
    <Play v-else :size="18" fill="currentColor" aria-hidden="true" />
  </button>
</template>

<style scoped>
.voice-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 99px;
  background: var(--brand-subtle);
  color: var(--text-brand);
  cursor: pointer;
}
.voice-button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.voice-button--on {
  background: var(--action);
  color: var(--on-action);
}
@media (hover: hover) {
  .voice-button:hover {
    background: var(--brand-muted);
  }
  .voice-button--on:hover {
    background: var(--action-hover);
  }
}
.voice-button .spin {
  width: 18px;
  height: 18px;
}
</style>
