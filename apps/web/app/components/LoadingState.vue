<script setup lang="ts">
/**
 * The part of a page that waits for its data (P1Loading*): the skeleton in
 * the slot is laid out at once, so the page does not move, but drawn only
 * when `shown` (after the first 150ms of waiting). It stacks its children
 * with the gap of the stack it sits in. `label` names what loads, for a
 * part of a page (P1LoadingParts: 成員載入中…).
 */
defineProps<{ label?: string; shown: boolean }>();
const { t } = useSite();
</script>

<template>
  <div
    class="loading-state"
    :class="{ 'loading-state--waiting': !shown }"
    aria-busy="true"
  >
    <p class="hd-sr" role="status">
      {{ shown ? (label ?? t('common.loading')) : '' }}
    </p>
    <div class="loading-state__body" aria-hidden="true" inert>
      <slot />
    </div>
  </div>
</template>
