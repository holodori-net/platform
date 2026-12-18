<script setup lang="ts">
import { ArrowDown, ArrowUp, ChevronDown } from '@lucide/vue';

import {
  defaultDirection,
  type Direction,
  type SortKey,
  sortKeys,
} from '~/composables/useCardFilters';

/**
 * Single-choice sort list. Choosing another key uses its default direction;
 * choosing the current one reverses it. It stays open until an outside click
 * or Esc.
 */
const props = defineProps<{ dir: Direction; sort: SortKey }>();
const emit = defineEmits<{ change: [sort: SortKey, dir: Direction] }>();
const { t } = useSite();

const open = ref(false);
const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const id = useId();

const label = (key: SortKey) => t(`sort.${key}`);
const directionLabel = (dir: Direction) =>
  t(dir === 'desc' ? 'sort.desc' : 'sort.asc');
const isStat = (key: SortKey): key is 'performance' | 'sense' | 'technique' =>
  key === 'performance' || key === 'technique' || key === 'sense';

function choose(key: SortKey) {
  const dir =
    key === props.sort
      ? props.dir === 'asc'
        ? 'desc'
        : 'asc'
      : defaultDirection(key);
  emit('change', key, dir);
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
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="id"
      @click="open = !open"
    >
      {{ t('sort.label') }}{{ label(props.sort) }}
      <span role="img" :aria-label="directionLabel(props.dir)">
        <ArrowDown v-if="props.dir === 'desc'" :size="15" aria-hidden="true" />
        <ArrowUp v-else :size="15" aria-hidden="true" />
      </span>
      <ChevronDown :size="15" aria-hidden="true" />
    </button>
    <ul
      v-if="open"
      :id="id"
      role="listbox"
      :aria-label="t('sort.title')"
      class="filter-popover sort-list"
    >
      <li
        v-for="key in sortKeys"
        :key="key"
        role="option"
        tabindex="0"
        :aria-selected="key === props.sort"
        :aria-label="
          key === props.sort
            ? `${label(key)}, ${directionLabel(props.dir)}`
            : label(key)
        "
        class="sort-option"
        :class="{ 'sort-option--selected': key === props.sort }"
        @click="choose(key)"
        @keydown.enter.prevent="choose(key)"
        @keydown.space.prevent="choose(key)"
      >
        <StatIcon
          v-if="isStat(key)"
          named
          :stat="key"
          class="sort-option__icon"
        />
        <span v-else class="sort-option__icon" aria-hidden="true" />
        <span class="sort-option__label">{{ label(key) }}</span>
        <span class="sort-option__dir" aria-hidden="true">
          <template v-if="key === props.sort">
            <ArrowDown v-if="props.dir === 'desc'" :size="15" />
            <ArrowUp v-else :size="15" />
          </template>
          <template v-else>
            <ArrowDown v-if="defaultDirection(key) === 'desc'" :size="15" />
            <ArrowUp v-else :size="15" />
          </template>
        </span>
      </li>
    </ul>
  </div>
</template>
