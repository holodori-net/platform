<script setup lang="ts">
import type { VoiceState } from '~/composables/useVoicePlayer';

import { gameLanguageTags } from '~/utils/locales';
import { formatClock } from '~/utils/music';

/**
 * One spoken line (P1Detail 卡片語音): its button, name and text, with the
 * progress along the bottom while it plays. A long line shows two lines of
 * its text until it is opened, and playing it opens it. The list around it
 * sets the width of the names with `--voice-name`.
 */
export interface VoiceRow {
  /** Stored path of the audio; a line without it is left out. */
  audio: null | string;
  /** A long line: two lines of it show until it is opened. */
  foldable?: boolean;
  id: string;
  name: string;
  text: string;
  textJa: string;
}

const props = defineProps<{
  /** The Japanese original shows below the text. */
  japanese: boolean;
  line: VoiceRow;
  state: VoiceState;
  /** Where the line playing now is, in seconds. */
  time: { current: number; duration: number };
}>();
const emit = defineEmits<{ toggle: [] }>();
const { game, t } = useSite();
const lang = computed(() => gameLanguageTags[game.value]);

const open = ref(props.state !== 'idle');
function play() {
  if (props.state === 'idle') open.value = true;
  emit('toggle');
}
const progress = computed(() =>
  props.time.duration > 0
    ? Math.min(100, (props.time.current / props.time.duration) * 100)
    : 0,
);
</script>

<template>
  <li
    class="voice-line"
    :class="{
      'voice-line--folded': line.foldable && !open,
      'voice-line--on': state === 'playing',
    }"
  >
    <VoicePlayButton
      class="voice-line__play"
      :name="line.name"
      :state="state"
      @click="play"
    />
    <span class="voice-line__name" :lang="lang">{{ line.name }}</span>
    <div class="voice-line__body">
      <p class="voice-line__text" :lang="lang">{{ line.text }}</p>
      <p
        v-if="japanese"
        class="voice-line__text voice-line__text--ja"
        lang="ja"
      >
        {{ line.textJa }}
      </p>
      <div v-if="line.foldable || state === 'failed'" class="voice-line__more">
        <button
          v-if="line.foldable"
          type="button"
          :aria-expanded="open"
          @click="open = !open"
        >
          {{ t(open ? 'voice.less' : 'voice.more') }}
        </button>
        <span
          v-if="line.foldable && state === 'playing'"
          class="voice-line__time"
          >{{ formatClock(time.current * 1000) }} /
          {{ formatClock(time.duration * 1000) }}</span
        >
        <span v-if="state === 'failed'" role="status">{{
          t('voice.failed')
        }}</span>
      </div>
    </div>
    <span
      v-if="state === 'playing'"
      class="voice-line__progress"
      :style="{ width: `${progress}%` }"
      aria-hidden="true"
    />
  </li>
</template>

<style scoped>
.voice-line {
  position: relative;
  display: grid;
  grid-template-columns: 40px var(--voice-name, 80px) minmax(0, 1fr);
  gap: 0 12px;
  align-items: start;
  padding: 8px 16px 8px 12px;
}
.voice-line + .voice-line {
  border-top: 1px solid color-mix(in srgb, var(--border) 60%, var(--surface));
}
.voice-line--on {
  background: var(--surface-raised);
}
.voice-line__name {
  padding: 9px 0;
  font-size: 13px;
  line-height: 22px;
  font-weight: 700;
  color: var(--text-muted);
}
.voice-line--on .voice-line__name {
  color: var(--text-brand);
}
.voice-line__body {
  min-width: 0;
  padding: 9px 0;
  font-size: 14px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
.voice-line__text {
  margin: 0;
  white-space: pre-line;
}
.voice-line__text--ja {
  margin-top: 2px;
  font-size: 13px;
  line-height: 21px;
  color: var(--text-muted);
}
.voice-line--folded .voice-line__text {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
}
.voice-line__more {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 12px;
  min-height: 22px;
  margin-top: 4px;
  font-size: 13px;
  line-height: 22px;
  color: var(--text-muted);
}
.voice-line__more button {
  position: relative;
  margin: -1px 0;
  padding: 1px 0;
  border: 0;
  background: transparent;
  color: var(--text-brand);
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
/* A 40px target around the small text. */
.voice-line__more button::after {
  content: '';
  position: absolute;
  inset: -9px -8px;
}
@media (hover: hover) {
  .voice-line__more button:hover {
    text-decoration: underline;
  }
}
.voice-line__more button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 4px;
}
.voice-line__time {
  font-variant-numeric: tabular-nums;
}
.voice-line__progress {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--action);
  /* The player tells the time about four times a second. */
  transition: width 0.25s linear;
}
@media (prefers-reduced-motion: reduce) {
  .voice-line__progress {
    transition: none;
  }
}
@container (max-width: 760px) {
  .voice-line {
    grid-template-columns: 40px minmax(0, 1fr);
    padding: 10px 12px;
  }
  .voice-line__play {
    grid-row: 1 / 3;
  }
  .voice-line__name {
    grid-column: 2;
    padding: 0;
    line-height: 20px;
  }
  .voice-line__body {
    grid-column: 2;
    padding: 0;
  }
}
</style>
