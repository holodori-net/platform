<script setup lang="ts">
import { Play, RotateCcw, Square } from '@lucide/vue';

import type { VoiceState } from '~/composables/useVoicePlayer';

import { gameLanguageTags } from '~/utils/locales';
import { formatClock } from '~/utils/music';

/**
 * Spoken lines with what is said in them (P1Detail 卡片語音): one row per
 * line, in one list per group side by side where they fit. The texts are in
 * the game language; a switch adds the Japanese original below each.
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
  groups: readonly (readonly VoiceRow[])[];
  title: string;
}>();
const { game, t } = useSite();
const lang = computed(() => gameLanguageTags[game.value]);
const asset = useAssetUrl();
const voice = useVoicePlayer();

const lists = computed(() =>
  props.groups
    .map((group) =>
      group.flatMap((line) => {
        const src = asset(line.audio);
        return src ? [{ ...line, src, state: voice.stateOf(src) }] : [];
      }),
    )
    .filter((group) => group.length),
);

const action = (state: VoiceState) =>
  state === 'idle'
    ? 'voice.play'
    : state === 'failed'
      ? 'voice.retry'
      : state === 'loading'
        ? 'voice.loading'
        : 'voice.stop';

/** The long lines shown whole. Playing one from its row opens it. */
const opened = ref(new Set<string>());
function setOpen(id: string, open: boolean) {
  if (open) opened.value.add(id);
  else opened.value.delete(id);
}
function play(line: { foldable?: boolean; id: string; src: string }) {
  if (line.foldable && voice.stateOf(line.src) === 'idle')
    setOpen(line.id, true);
  voice.toggle(line.src);
}

const progress = computed(() =>
  voice.duration.value > 0
    ? Math.min(100, (voice.currentTime.value / voice.duration.value) * 100)
    : 0,
);

// --- The Japanese original: kept for every page, off until asked for ---
const STORED = 'holodori-voice-japanese';
const translated = computed(() => game.value !== 'jpn');
const japanese = ref(false);
onMounted(() => {
  try {
    japanese.value = localStorage.getItem(STORED) === '1';
  } catch {
    // Storage can be blocked; the texts then start without the Japanese.
  }
});
function setJapanese(event: Event) {
  japanese.value = (event.target as HTMLInputElement).checked;
  try {
    localStorage.setItem(STORED, japanese.value ? '1' : '0');
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
}
</script>

<template>
  <section v-if="lists.length" class="voice-lines" :aria-label="title">
    <div class="voice-lines__head">
      <h2>{{ title }}</h2>
      <label v-if="translated" class="voice-lines__switch">
        <span>{{ t('voice.japanese') }}</span>
        <input
          type="checkbox"
          role="switch"
          :checked="japanese"
          @change="setJapanese"
        />
        <span class="voice-lines__track" aria-hidden="true"><span /></span>
      </label>
    </div>
    <div class="voice-lines__groups">
      <ul v-for="(list, n) in lists" :key="n">
        <li
          v-for="line in list"
          :key="line.id"
          class="voice-line"
          :class="{
            'voice-line--folded': line.foldable && !opened.has(line.id),
            'voice-line--on': line.state === 'playing',
          }"
        >
          <button
            type="button"
            class="voice-line__play"
            :aria-label="t(action(line.state), { name: line.name })"
            :aria-pressed="line.state === 'playing'"
            :aria-busy="line.state === 'loading' || undefined"
            @click="play(line)"
          >
            <span
              v-if="line.state === 'loading'"
              class="spin"
              aria-hidden="true"
            />
            <Square
              v-else-if="line.state === 'playing'"
              :size="16"
              fill="currentColor"
              aria-hidden="true"
            />
            <RotateCcw
              v-else-if="line.state === 'failed'"
              :size="18"
              aria-hidden="true"
            />
            <Play v-else :size="18" fill="currentColor" aria-hidden="true" />
          </button>
          <span class="voice-line__name" :lang="lang">{{ line.name }}</span>
          <div class="voice-line__body">
            <p class="voice-line__text" :lang="lang">{{ line.text }}</p>
            <p
              v-if="translated && japanese"
              class="voice-line__text voice-line__text--ja"
              lang="ja"
            >
              {{ line.textJa }}
            </p>
            <div
              v-if="line.foldable || line.state === 'failed'"
              class="voice-line__more"
            >
              <button
                v-if="line.foldable"
                type="button"
                :aria-expanded="opened.has(line.id)"
                @click="setOpen(line.id, !opened.has(line.id))"
              >
                {{ t(opened.has(line.id) ? 'voice.less' : 'voice.more') }}
              </button>
              <span
                v-if="line.foldable && line.state === 'playing'"
                class="voice-line__time"
                >{{ formatClock(voice.currentTime.value * 1000) }} /
                {{ formatClock(voice.duration.value * 1000) }}</span
              >
              <span v-if="line.state === 'failed'" role="status">{{
                t('voice.failed')
              }}</span>
            </div>
          </div>
          <span
            v-if="line.state === 'playing'"
            class="voice-line__progress"
            :style="{ width: `${progress}%` }"
            aria-hidden="true"
          />
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
/* The block turns into one column by its own width, not the window's. */
.voice-lines {
  --line: color-mix(in srgb, var(--border) 60%, var(--surface));
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.voice-lines__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
}
.voice-lines h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.voice-lines__groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}
.voice-lines ul {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  overflow: hidden;
}
.voice-line {
  position: relative;
  display: grid;
  grid-template-columns: 40px 80px minmax(0, 1fr);
  gap: 0 12px;
  align-items: start;
  padding: 8px 16px 8px 12px;
}
.voice-line + .voice-line {
  border-top: 1px solid var(--line);
}
/* Folded, the long line keeps the two lists beside it level. */
.voice-line--folded {
  min-height: 114px;
}
.voice-line--on {
  background: var(--surface-raised);
}
.voice-line__play {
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
.voice-line__play:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.voice-line--on .voice-line__play {
  background: var(--action);
  color: var(--on-action);
}
@media (hover: hover) {
  .voice-line__play:hover {
    background: var(--brand-muted);
  }
  .voice-line--on .voice-line__play:hover {
    background: var(--action-hover);
  }
}
.voice-line__play .spin {
  width: 18px;
  height: 18px;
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
.voice-lines__switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  font-size: 14px;
  cursor: pointer;
}
.voice-lines__switch input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}
.voice-lines__track {
  position: relative;
  display: inline-block;
  width: 46px;
  height: 26px;
  border-radius: 99px;
  background: color-mix(in srgb, var(--border-control) 75%, var(--surface));
  transition: background-color 0.15s;
}
.voice-lines__track span {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 99px;
  /* fixed-colour: switch knobs are white in light and dark, as designed. */
  background: #ffffff;
  box-shadow: 0 1px 2px #0003;
  transition: left 0.15s;
}
.voice-lines__switch input:checked + .voice-lines__track {
  background: var(--action);
}
.voice-lines__switch input:checked + .voice-lines__track span {
  left: 23px;
}
.voice-lines__switch input:focus-visible + .voice-lines__track {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
@media (hover: hover) {
  .voice-lines__switch:hover .voice-lines__track {
    filter: brightness(0.92);
  }
}
@media (prefers-reduced-motion: reduce) {
  .voice-line__progress,
  .voice-lines__track,
  .voice-lines__track span {
    transition: none;
  }
}
@container (max-width: 760px) {
  .voice-lines__groups {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  /* One list on phones: the groups join into one box. */
  .voice-lines ul:not(:first-child) {
    border-top-color: var(--line);
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }
  .voice-lines ul:not(:last-child) {
    border-bottom: 0;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }
  .voice-line {
    grid-template-columns: 40px minmax(0, 1fr);
    padding: 10px 12px;
  }
  .voice-line--folded {
    min-height: 0;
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
