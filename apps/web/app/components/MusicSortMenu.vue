<script setup lang="ts">
import { ArrowDown, ArrowUp, ChevronDown } from '@lucide/vue';

import {
  type Difficulty,
  difficulties,
  difficultyColor,
  difficultyName,
} from '~/utils/music';
import {
  defaultMusicDirection,
  type MusicDirection,
  isDifficultySort,
  type MusicSortKey,
  musicSortKeys,
} from '~/utils/music-list';

/**
 * The music list's sort (P2MusicFilters 7, P2MusicStates 6), working like
 * the card list's: choosing another key uses its default direction, the
 * current one reverses it. A four-part 難度 switch on top sets the
 * difficulty every per-difficulty sort reads; those rows name it on the
 * right. It stays open until an outside click or Esc.
 */
const props = defineProps<{
  diff: Difficulty;
  dir: MusicDirection;
  sort: MusicSortKey;
}>();
const emit = defineEmits<{
  change: [sort: MusicSortKey, dir: MusicDirection, diff: Difficulty];
}>();
const { t } = useSite();
const list = useMusicListText();
const text = useMusicText();

const open = ref(false);
const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const id = useId();

const labelKeys = {
  bpm: 'sort.bpm',
  feverShare: null,
  length: 'sort.length',
  level: 'sort.level',
  multiplier: null,
  notes: 'sort.notes',
  nps: 'sort.nps',
  order: 'sort.order',
  released: 'sort.released',
  score: null,
  skillShare: null,
  title: 'sort.title',
} as const;
function label(key: MusicSortKey) {
  const own = labelKeys[key];
  if (own) return list(own);
  return text(
    key === 'score'
      ? 'eff.score'
      : key === 'skillShare'
        ? 'eff.skillShare'
        : key === 'feverShare'
          ? 'eff.feverShare'
          : 'eff.multiplier',
  );
}
const hint = (key: MusicSortKey) =>
  key === 'score'
    ? text('eff.scoreHint')
    : key === 'feverShare'
      ? text('eff.feverShareHint')
      : null;
function directionLabel(key: MusicSortKey, dir: MusicDirection) {
  if (key === 'released' || key === 'order')
    return list(dir === 'desc' ? 'sort.newest' : 'sort.oldest');
  if (key === 'title')
    return list(dir === 'asc' ? 'sort.titleAsc' : 'sort.titleDesc');
  return list(dir === 'desc' ? 'sort.desc' : 'sort.asc');
}
const buttonLabel = computed(() =>
  list('sort.label', {
    dir: directionLabel(props.sort, props.dir),
    name: isDifficultySort(props.sort)
      ? `${label(props.sort)}・${difficultyName(props.diff)}`
      : label(props.sort),
  }),
);

function choose(key: MusicSortKey) {
  const dir =
    key === props.sort
      ? props.dir === 'asc'
        ? 'desc'
        : 'asc'
      : defaultMusicDirection(key);
  emit('change', key, dir, props.diff);
}
function pickDifficulty(difficulty: Difficulty) {
  emit('change', props.sort, props.dir, difficulty);
}
function onPointer(event: PointerEvent) {
  if (open.value && !root.value?.contains(event.target as Node))
    open.value = false;
}
function onKey(event: KeyboardEvent) {
  if (open.value && event.key === 'Escape') {
    open.value = false;
    button.value?.focus();
  }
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
      class="sort-button"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-controls="id"
      @click="open = !open"
    >
      {{ buttonLabel }}
      <ChevronDown :size="15" aria-hidden="true" />
    </button>
    <div
      v-if="open"
      class="sheet-scrim"
      aria-hidden="true"
      @click="open = false"
    />
    <section
      v-if="open"
      :id="id"
      role="dialog"
      :aria-label="t('sort.title')"
      class="filter-popover music-sort"
    >
      <b class="music-sort__title">{{ t('sort.title') }}</b>
      <fieldset class="music-sort__diff">
        <legend>{{ list('sort.difficulty') }}</legend>
        <div>
          <button
            v-for="difficulty in difficulties"
            :key="difficulty"
            type="button"
            :aria-pressed="props.diff === difficulty"
            @click="pickDifficulty(difficulty)"
          >
            <span
              class="music-sort__dot"
              :style="{ background: difficultyColor(difficulty) }"
              aria-hidden="true"
            />{{ difficultyName(difficulty) }}
          </button>
        </div>
      </fieldset>
      <ul role="listbox" :aria-label="t('sort.title')" class="music-sort__list">
        <li
          v-for="key in musicSortKeys"
          :key="key"
          role="option"
          tabindex="0"
          :aria-selected="key === props.sort"
          :aria-label="
            [
              label(key),
              ...(isDifficultySort(key) ? [difficultyName(props.diff)] : []),
              ...(key === props.sort ? [directionLabel(key, props.dir)] : []),
            ].join(', ')
          "
          class="sort-option"
          :class="{ 'sort-option--selected': key === props.sort }"
          @click="choose(key)"
          @keydown.enter.prevent="choose(key)"
          @keydown.space.prevent="choose(key)"
        >
          <span class="sort-option__label"
            >{{ label(key)
            }}<small v-if="hint(key)" class="music-sort__hint">{{
              hint(key)
            }}</small></span
          >
          <span
            v-if="isDifficultySort(key) && key !== props.sort"
            class="music-sort__tag"
            aria-hidden="true"
            ><span
              class="music-sort__dot"
              :style="{ background: difficultyColor(props.diff) }"
            />{{ difficultyName(props.diff) }}</span
          >
          <span v-else class="sort-option__dir" aria-hidden="true">
            <template v-if="key === props.sort">
              <ArrowDown v-if="props.dir === 'desc'" :size="15" />
              <ArrowUp v-else :size="15" />
            </template>
            <template v-else>
              <ArrowDown
                v-if="defaultMusicDirection(key) === 'desc'"
                :size="15"
              />
              <ArrowUp v-else :size="15" />
            </template>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.music-sort {
  max-height: min(80vh, 760px);
  width: 360px;
  gap: 10px;
  padding: 16px;
  border-radius: 14px;
}
.music-sort__title {
  font-size: 15px;
}
.music-sort__diff {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}
.music-sort__diff legend {
  padding: 0;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--text-muted);
}
.music-sort__diff div {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  background: var(--surface-sunken);
}
.music-sort__diff button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 32px;
  padding: 0 2px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
@media (hover: hover) {
  .music-sort__diff button:hover {
    color: var(--text);
  }
}
.music-sort__diff button[aria-pressed='true'] {
  background: var(--surface);
  color: var(--text-brand);
  font-weight: 700;
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 1px 2px #0000001f;
}
html[data-theme$='dark'] .music-sort__diff button[aria-pressed='true'] {
  background: var(--pill-neutral);
}
.music-sort__dot {
  flex: none;
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.music-sort__list {
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.music-sort__list .sort-option {
  padding: 4px 12px;
}
.music-sort__hint {
  display: block;
  font-size: 11px;
  line-height: 15px;
  font-weight: 400;
  color: var(--text-faint);
}
.music-sort__tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-faint);
  white-space: nowrap;
}
@media (max-width: 640px) {
  .music-sort {
    width: auto;
  }
}
</style>
