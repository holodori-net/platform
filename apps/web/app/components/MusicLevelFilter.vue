<script setup lang="ts">
import { X } from '@lucide/vue';

import {
  type Difficulty,
  difficulties,
  difficultyChip,
  difficultyColor,
  difficultyName,
} from '~/utils/music';
import { type LevelRanges, levelFilterActive } from '~/utils/music-list';

/**
 * The 難度 filter (P2MusicFilters 5): one row per difficulty, each with
 * its own level range over a histogram of its levels. A song passes when
 * any set range holds. An untouched row reads 不限 and is no condition.
 */
const props = defineProps<{
  /** The lowest and highest level of each difficulty. */
  bounds: Record<Difficulty, [number, number]>;
  /** Songs per level of each difficulty, given the other filters. */
  histograms: Record<Difficulty, ReadonlyMap<number, number>>;
  matched: number;
  /** Songs each set range keeps on its own, given the other filters. */
  rangeCounts: Partial<Record<Difficulty, number>>;
  value: LevelRanges;
}>();
const emit = defineEmits<{
  change: [value: LevelRanges];
  /** The ranges while a slider shows one not yet set; null after. */
  preview: [value: LevelRanges | null];
}>();
const list = useMusicListText();

/** The range a slider shows before it is set (dragged or just let go). */
const dragged = ref<null | {
  difficulty: Difficulty;
  range: [number, number] | null;
}>(null);
/** The ranges as they read now: the dragged one in place of its own. */
const ranges = computed<LevelRanges>(() => {
  const drag = dragged.value;
  if (!drag) return props.value;
  const next: LevelRanges = { ...props.value };
  if (drag.range) next[drag.difficulty] = drag.range;
  else delete next[drag.difficulty];
  return next;
});
/** Songs a row's range keeps; a dragged range counts its bars. */
function rangeCount(difficulty: Difficulty) {
  const drag = dragged.value;
  if (drag?.difficulty !== difficulty || !drag.range)
    return props.rangeCounts[difficulty] ?? 0;
  let n = 0;
  for (const [level, count] of props.histograms[difficulty])
    if (level >= drag.range[0] && level <= drag.range[1]) n += count;
  return n;
}
function preview(
  difficulty: Difficulty,
  shown: null | { range: [number, number] | null },
) {
  dragged.value = shown && { difficulty, range: shown.range };
  emit('preview', shown && ranges.value);
}

const setCount = computed(
  () => difficulties.filter((key) => ranges.value[key]).length,
);
function bars(difficulty: Difficulty) {
  const [min, max] = props.bounds[difficulty];
  return Array.from({ length: max - min + 1 }, (_, i) => {
    const level = min + i;
    const count = props.histograms[difficulty].get(level) ?? 0;
    return {
      count,
      from: level,
      label: `${difficultyName(difficulty)} ${level}・${list('filter.songs', { n: count })}`,
      to: level,
    };
  });
}
function ticks(difficulty: Difficulty) {
  const [min, max] = props.bounds[difficulty];
  const marks = [min, max];
  for (let level = Math.ceil(min / 5) * 5; level <= max; level += 5)
    if (level - min >= 2 && max - level >= 2) marks.push(level);
  return marks;
}
function set(difficulty: Difficulty, range: [number, number] | null) {
  const next: LevelRanges = { ...props.value };
  if (range) next[difficulty] = range;
  else delete next[difficulty];
  emit('change', next);
}
</script>

<template>
  <FilterMenu
    :label="list('filter.level')"
    :active="levelFilterActive(props.value)"
    :matched="props.matched"
    :matched-text="list('filter.matched')"
    :selected="setCount"
    :selected-label="list('filter.levelSet', { n: setCount })"
    :hint="list('filter.levelHint')"
    class="level-filter"
    @clear="emit('change', {})"
  >
    <template #value>{{
      setCount === 1
        ? difficultyName(difficulties.find((key) => ranges[key])!)
        : setCount
    }}</template>
    <div class="level-filter__rows">
      <div
        v-for="difficulty in difficulties"
        :key="difficulty"
        role="group"
        :aria-label="difficultyName(difficulty)"
        class="level-filter__row"
        :class="{ 'level-filter__row--set': ranges[difficulty] }"
        :style="{ '--diff': difficultyColor(difficulty) }"
      >
        <div class="level-filter__head">
          <span
            class="level-filter__pill"
            :style="difficultyChip(difficulty)"
            >{{ difficultyName(difficulty) }}</span
          >
          <template v-if="ranges[difficulty]">
            <b>{{
              list('filter.levelRange', {
                from: ranges[difficulty]![0],
                to: ranges[difficulty]![1],
              })
            }}</b>
            <span class="level-filter__count">{{
              list('filter.songs', { n: rangeCount(difficulty) })
            }}</span>
            <button
              type="button"
              class="level-filter__clear"
              :aria-label="
                list('filter.clearLevel', { name: difficultyName(difficulty) })
              "
              @click="set(difficulty, null)"
            >
              <X :size="16" aria-hidden="true" />
            </button>
          </template>
          <span v-else class="level-filter__any">{{ list('filter.any') }}</span>
        </div>
        <MusicRangeSlider
          :bars="bars(difficulty)"
          :color="difficultyColor(difficulty)"
          :labels="[
            list('filter.levelMin', { name: difficultyName(difficulty) }),
            list('filter.levelMax', { name: difficultyName(difficulty) }),
          ]"
          :min="props.bounds[difficulty][0]"
          :max="props.bounds[difficulty][1]"
          :scale="[
            props.bounds[difficulty][0] - 0.5,
            props.bounds[difficulty][1] + 0.5,
          ]"
          :ticks="ticks(difficulty)"
          :value="props.value[difficulty] ?? null"
          @change="(range) => set(difficulty, range)"
          @preview="(range) => preview(difficulty, range)"
        />
      </div>
    </div>
  </FilterMenu>
</template>

<style scoped>
.level-filter :deep(.filter-popover) {
  width: 440px;
  max-height: min(85vh, 760px);
}
@media (max-width: 640px) {
  .level-filter :deep(.filter-popover) {
    width: auto;
  }
}
.level-filter__rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.level-filter__row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 10px 4px;
  border-radius: 12px;
}
.level-filter__row--set {
  background: color-mix(in srgb, var(--diff) 8%, transparent);
}
.level-filter__head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 28px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.level-filter__pill {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}
.level-filter__count,
.level-filter__any {
  font-size: 12px;
  color: var(--text-muted);
}
.level-filter__clear {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 999px;
  background: none;
  color: var(--text-muted);
  cursor: pointer;
}
@media (hover: hover) {
  .level-filter__clear:hover {
    background: var(--surface-sunken);
  }
}
</style>
