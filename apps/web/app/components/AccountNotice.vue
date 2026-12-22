<script setup lang="ts">
import { CircleAlert } from '@lucide/vue';

import type { FunctionalComponent } from 'vue';

/**
 * A notice inside a card or dialog (P6AuthStates 3): what went wrong, and
 * in the slot `action` a button that helps.
 */
const { icon = CircleAlert as FunctionalComponent, tone } = defineProps<{
  icon?: FunctionalComponent;
  tone: 'danger' | 'neutral' | 'warning';
}>();
</script>

<template>
  <div class="account-notice" :class="`account-notice--${tone}`" role="alert">
    <component :is="icon" :size="18" aria-hidden="true" />
    <span class="account-notice__text"><slot /></span>
    <slot name="action" />
  </div>
</template>

<style scoped>
.account-notice {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 14px;
  line-height: 20px;
}
.account-notice > svg {
  flex: none;
}
.account-notice__text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.account-notice--danger {
  background: var(--danger-subtle);
  color: var(--danger);
}
.account-notice--warning {
  background: var(--warning-subtle);
  color: var(--warning);
}
.account-notice--neutral {
  background: var(--surface-sunken);
  color: var(--text);
}
</style>
