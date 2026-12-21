<script setup lang="ts">
import { RotateCcw, SlidersVertical } from '@lucide/vue';

import {
  type MusicDisplayKey,
  musicDisplayKeys,
} from '~/composables/useMusicDisplay';

/**
 * The music list's 顯示 button and panel (P2MusicFilters 8): three
 * switches for whole parts of the cards, each with a line naming what it
 * covers, and a reset to the defaults like the cards' panel. Changes
 * apply at once and stay in this browser.
 */
const { t } = useSite();
const list = useMusicListText();
const musicDisplay = useMusicDisplay();
const display = musicDisplay.display;

const open = ref(false);
const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const id = useId();

const names = {
  eff: ['display.eff', 'display.effHint'],
  extra: ['display.extra', 'display.extraHint'],
  info: ['display.info', 'display.infoHint'],
} as const satisfies Record<MusicDisplayKey, readonly [string, string]>;

function close(focus = false) {
  open.value = false;
  if (focus) button.value?.focus();
}
function onPointer(event: PointerEvent) {
  if (open.value && !root.value?.contains(event.target as Node)) close();
}
function onKey(event: KeyboardEvent) {
  if (open.value && event.key === 'Escape') close(true);
}
onMounted(() => {
  document.addEventListener('pointerdown', onPointer);
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointer);
  document.removeEventListener('keydown', onKey);
});
</script>

<template>
  <div ref="root" class="filter-menu filter-menu--end">
    <button
      ref="button"
      type="button"
      class="display-button"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-controls="id"
      @click="open = !open"
    >
      <SlidersVertical :size="18" aria-hidden="true" />{{ t('display.button') }}
    </button>
    <div v-if="open" class="sheet-scrim" aria-hidden="true" @click="close()" />
    <section
      v-if="open"
      :id="id"
      role="dialog"
      :aria-label="t('display.title')"
      class="filter-popover music-display"
    >
      <b class="music-display__title">{{ t('display.button') }}</b>
      <ul class="music-display__list">
        <li v-for="key in musicDisplayKeys" :key="key">
          <button
            type="button"
            role="switch"
            class="music-display__row"
            :aria-checked="display[key]"
            @click="musicDisplay.toggle(key)"
          >
            <span class="music-display__text">
              <span>{{ list(names[key][0]) }}</span>
              <small>{{ list(names[key][1]) }}</small>
            </span>
            <span
              class="music-display__switch"
              :class="{ 'music-display__switch--on': display[key] }"
              aria-hidden="true"
            />
          </button>
        </li>
      </ul>
      <button
        type="button"
        class="display-panel__reset"
        @click="musicDisplay.reset()"
      >
        <RotateCcw :size="15" aria-hidden="true" />{{ t('display.reset') }}
      </button>
    </section>
  </div>
</template>

<style scoped>
.music-display {
  width: 440px;
  gap: 8px;
  padding: 16px;
  border-radius: 14px;
}
.music-display__title {
  font-size: 15px;
}
.music-display__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.music-display__row {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  min-height: 56px;
  padding: 8px 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .music-display__row:hover {
    background: var(--surface-sunken);
  }
}
.music-display__row:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}
.music-display__text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  font-size: 14px;
  line-height: 20px;
}
.music-display__text small {
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.music-display__switch {
  position: relative;
  flex: none;
  width: 40px;
  height: 24px;
  border-radius: 99px;
  background: var(--border);
  transition: background 0.15s ease;
}
.music-display__switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 99px;
  /* fixed-colour: switch knobs are white in light and dark, as designed. */
  background: #fff;
  box-shadow: 0 1px 2px #00000033;
  transition: left 0.15s ease;
}
.music-display__switch--on {
  background: var(--action);
}
.music-display__switch--on::after {
  left: 19px;
}
@media (prefers-reduced-motion: reduce) {
  .music-display__switch,
  .music-display__switch::after {
    transition: none;
  }
}
@media (max-width: 640px) {
  .music-display {
    width: auto;
  }
}
</style>
