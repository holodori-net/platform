<script setup lang="ts">
import { RotateCcw } from '@lucide/vue';

/**
 * The compare table's controls: the filter that keeps only rows that differ
 * and the button that puts every card back to its highest level and bloom 5.
 * Wide windows put them in the table's first header cell; phones in a
 * toolbar above the table, so the sticky label column stays narrow.
 */
const onlyDifferent = defineModel<boolean>('onlyDifferent', {
  required: true,
});
const emit = defineEmits<{ reset: [] }>();
const { t } = useSite();
</script>

<template>
  <div class="compare-controls">
    <label class="compare-controls__check">
      <input v-model="onlyDifferent" type="checkbox" />
      {{ t('compare.onlyDifferent') }}
    </label>
    <button
      type="button"
      class="compare-controls__reset"
      @click="emit('reset')"
    >
      <RotateCcw :size="16" aria-hidden="true" />{{ t('compare.reset') }}
    </button>
  </div>
</template>

<style scoped>
.compare-controls {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: var(--space-3);
}
.compare-controls__check {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
  font-size: 13px;
  cursor: pointer;
}
.compare-controls__check input {
  flex: none;
  width: 18px;
  height: 18px;
  accent-color: var(--action);
}
.compare-controls__reset {
  display: inline-flex;
  align-self: flex-start;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-brand);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

/* The toolbar above the table on phones: one row that wraps. */
.compare-controls--bar {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  column-gap: var(--space-4);
  row-gap: var(--space-2);
}
.compare-controls--bar .compare-controls__reset {
  align-self: auto;
}
</style>
