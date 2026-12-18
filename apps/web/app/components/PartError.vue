<script setup lang="ts">
import { CircleAlert, RotateCcw } from '@lucide/vue';

/**
 * A part of a page whose data could not be loaded (P1LoadingParts): the rest
 * of the page goes on working, and this part offers to try again.
 */
defineProps<{ hint?: string; title: string }>();
const emit = defineEmits<{ retry: [] }>();
const { t } = useSite();
</script>

<template>
  <div class="part-error" role="alert">
    <CircleAlert :size="28" aria-hidden="true" class="part-error__icon" />
    <b>{{ title }}</b>
    <span v-if="hint">{{ hint }}</span>
    <button type="button" class="part-error__retry" @click="emit('retry')">
      <RotateCcw :size="16" aria-hidden="true" />{{ t('error.retry') }}
    </button>
  </div>
</template>

<style scoped>
.part-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 20px 8px;
  text-align: center;
}
.part-error__icon {
  color: var(--text-muted);
}
.part-error b {
  font-size: 14px;
  color: var(--text);
}
.part-error span {
  font-size: 13px;
  color: var(--text-muted);
}
.part-error__retry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--border-control);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text-brand);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
@media (hover: hover) {
  .part-error__retry:hover {
    background: var(--surface-raised);
  }
}
.part-error__retry:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
</style>
