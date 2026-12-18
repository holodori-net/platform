<script setup lang="ts">
import { Check } from '@lucide/vue';

import { shapeCells } from '~/utils/connect-shapes';

/**
 * The connect-range filter (P1ConnectFilter): one tile per range, with a
 * picture of the reached cells and how many cards would match. Ranges have
 * no names; the picture's label says how many cells it reaches.
 */
const props = defineProps<{
  matched: number;
  options: {
    count: number;
    key: string;
    positions: { x: number; y: number }[];
  }[];
  selected: string[];
}>();
const emit = defineEmits<{ set: [keys: string[]]; toggle: [key: string] }>();
const { t } = useSite();

const CELL = 11;
const STEP = 13;
const pictures = computed(() =>
  Object.fromEntries(
    props.options.map((option) => [option.key, shapeCells(option.positions)]),
  ),
);
/** A five-pointed star in a cell: the card's own position. */
function star(column: number, row: number) {
  const cx = 1 + column * STEP + CELL / 2;
  const cy = 1 + row * STEP + CELL / 2;
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? 4.6 : 1.9;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}
</script>

<template>
  <FilterMenu
    :label="t('filter.connect')"
    :active="props.selected.length > 0"
    :matched="props.matched"
    :selected="props.selected.length"
    :selected-label="t('filter.selectedShapes', { n: props.selected.length })"
    wide
    @clear="emit('set', [])"
  >
    <template #value>{{ props.selected.length }}</template>
    <template #actions>
      <button
        type="button"
        class="link-button connect-filter__all"
        @click="
          emit(
            'set',
            props.options
              .filter((o) => o.count > 0 || props.selected.includes(o.key))
              .map((o) => o.key),
          )
        "
      >
        {{ t('filter.selectAll') }}
      </button>
    </template>
    <div class="connect-filter">
      <button
        v-for="option in props.options"
        :key="option.key"
        type="button"
        class="connect-shape"
        :aria-pressed="props.selected.includes(option.key)"
        :disabled="option.count === 0 && !props.selected.includes(option.key)"
        @click="emit('toggle', option.key)"
      >
        <span
          v-if="props.selected.includes(option.key)"
          class="connect-shape__check"
          aria-hidden="true"
          ><Check :size="12" :stroke-width="3"
        /></span>
        <svg
          :width="pictures[option.key]!.size * STEP"
          :height="pictures[option.key]!.size * STEP"
          :viewBox="`0 0 ${pictures[option.key]!.size * STEP} ${pictures[option.key]!.size * STEP}`"
          role="img"
          :aria-label="t('filter.shapeCells', { n: option.positions.length })"
          class="connect-shape__grid"
        >
          <template
            v-for="cell in pictures[option.key]!.cells"
            :key="`${cell.column},${cell.row}`"
          >
            <rect
              :x="1 + cell.column * STEP"
              :y="1 + cell.row * STEP"
              :width="CELL"
              :height="CELL"
              rx="3"
              stroke-width="1.5"
              :class="cell.on ? 'connect-grid__on' : 'connect-grid__off'"
            />
            <polygon
              v-if="cell.origin"
              :points="star(cell.column, cell.row)"
              class="connect-grid__origin"
            />
          </template>
        </svg>
        <span class="connect-shape__count">{{
          t('filter.cards', { n: option.count })
        }}</span>
      </button>
    </div>
  </FilterMenu>
</template>

<style scoped>
.connect-filter {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
@media (max-width: 640px) {
  .connect-filter {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.connect-shape {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md, 12px);
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
.connect-shape[aria-pressed='true'] {
  padding: 9px 5px;
  border: 2px solid var(--action);
  background: var(--brand-subtle);
}
.connect-shape:disabled {
  opacity: 0.45;
  cursor: default;
}
.connect-shape:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.connect-shape__check {
  position: absolute;
  top: 6px;
  right: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 99px;
  background: var(--action);
  color: var(--on-action);
}
.connect-shape__grid {
  flex: none;
  display: block;
}
.connect-shape__count {
  font-size: 11px;
  line-height: 14px;
  color: var(--text-muted);
}
.connect-grid__off {
  fill: var(--surface-sunken);
  stroke: var(--border-control);
}
.connect-grid__on {
  fill: var(--action);
  stroke: var(--action-hover);
}
.connect-grid__origin {
  fill: var(--text);
}
</style>
