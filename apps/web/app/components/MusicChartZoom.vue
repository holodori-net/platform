<script setup lang="ts">
import { Minus, Plus } from '@lucide/vue';

import { MAX_ZOOM, MIN_ZOOM } from '~/utils/chart-zoom';

/**
 * How far the chart preview is stretched: closer, the zoom (back to 100%),
 * further apart. A mouse gets a line on the wheel; fingers pinch the chart.
 * The buttons stay in view while the chart, taller than many screens, scrolls
 * under them.
 */
const props = defineProps<{ zoom: number }>();
const emit = defineEmits<{ reset: []; step: [direction: -1 | 1] }>();
const tc = useChartText();

const percent = computed(() => `${Math.round(props.zoom * 100)}%`);
/** Known in the browser only, where the chart is shown at all. */
const wheelKey = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl';
const hint = computed(() => tc('zoom.hint', { key: '\n' }).split('\n'));
</script>

<template>
  <p class="chart-zoom__hint">
    {{ hint[0] }}<kbd>{{ wheelKey }}</kbd
    >{{ hint[1] }}
  </p>
  <div class="chart-zoom">
    <div role="group" :aria-label="tc('zoom.label')" class="chart-zoom__group">
      <button
        type="button"
        :aria-label="tc('zoom.out')"
        :title="tc('zoom.out')"
        :disabled="zoom <= MIN_ZOOM"
        @click="emit('step', -1)"
      >
        <Minus :size="18" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="chart-zoom__now"
        :class="{ 'is-zoomed': zoom !== 1 }"
        :aria-label="tc('zoom.now', { percent })"
        :title="tc('zoom.reset')"
        @click="emit('reset')"
      >
        {{ percent }}
      </button>
      <button
        type="button"
        :aria-label="tc('zoom.in')"
        :title="tc('zoom.in')"
        :disabled="zoom >= MAX_ZOOM"
        @click="emit('step', 1)"
      >
        <Plus :size="18" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
/* On the line of the buttons, but it stays there when they stick. */
.chart-zoom__hint {
  margin: 0 156px -39px 0;
  padding-top: 11px;
  text-align: right;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.chart-zoom__hint kbd {
  display: inline-block;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
}
.chart-zoom {
  position: sticky;
  top: 12px;
  z-index: 4;
  display: flex;
  justify-content: flex-end;
  pointer-events: none;
}
.chart-zoom__group {
  display: inline-flex;
  align-items: center;
  height: 40px;
  padding: 1px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 2px 8px #0000001f;
  pointer-events: auto;
}
.chart-zoom button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  touch-action: manipulation;
}
.chart-zoom .chart-zoom__now {
  min-width: 64px;
  padding: 0 8px;
  white-space: nowrap;
}
.chart-zoom .chart-zoom__now.is-zoomed {
  color: var(--text-brand);
}
.chart-zoom button:disabled {
  color: color-mix(in srgb, var(--text-muted) 40%, transparent);
  cursor: default;
}
@media (hover: hover) {
  .chart-zoom button:not(:disabled):hover {
    background: var(--surface-raised);
    color: var(--text-brand);
  }
}
.chart-zoom button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 0;
}
@media (max-width: 640px) {
  .chart-zoom__group {
    height: 44px;
  }
  .chart-zoom button {
    min-width: 44px;
    height: 40px;
    font-size: 14px;
  }
  .chart-zoom .chart-zoom__now {
    min-width: 72px;
  }
}
@media (hover: none), (max-width: 640px) {
  .chart-zoom__hint {
    display: none;
  }
}
</style>
