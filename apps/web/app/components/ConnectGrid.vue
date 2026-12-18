<script setup lang="ts">
import { buildConnectGraphGrid } from '@holodori/game-data/model/cards/connect-graph';

/** The cells a connect effect reaches, around the card's own position. */
const props = defineProps<{
  label: string;
  positions: { x: number; y: number }[];
}>();
const grid = computed(() => buildConnectGraphGrid(props.positions));
const CELL = 22;
const STEP = 26;
const size = computed(() => grid.value.size * STEP);
const at = (index: number) => 2 + index * STEP;
/** A five-pointed star centred in a cell. */
function star(column: number, row: number) {
  const cx = at(column) + CELL / 2;
  const cy = at(row) + CELL / 2;
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? 9.2 : 3.9;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}
</script>

<template>
  <svg
    class="connect-grid"
    width="112"
    height="112"
    :viewBox="`0 0 ${size} ${size}`"
    role="img"
    :aria-label="label"
  >
    <title>{{ label }}</title>
    <template v-for="cell in grid.cells" :key="`${cell.x},${cell.y}`">
      <rect
        :x="at(cell.column)"
        :y="at(cell.row)"
        :width="CELL"
        :height="CELL"
        rx="3"
        stroke-width="1.5"
        :class="cell.affected ? 'connect-grid__on' : 'connect-grid__off'"
      />
      <polygon
        v-if="cell.origin"
        :points="star(cell.column, cell.row)"
        class="connect-grid__origin"
      />
    </template>
  </svg>
</template>

<style scoped>
.connect-grid {
  flex: none;
  display: block;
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
