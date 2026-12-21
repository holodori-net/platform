<script setup lang="ts">
import { RotateCw, X } from '@lucide/vue';

/**
 * The notice of a new version (P1Update). The new version takes over only
 * when the visitor reloads from here; closing it leaves the change to the
 * next time the site is opened.
 */
const { updateWaiting } = useAppState();
const { $app } = useNuxtApp();
const text = useAppText();
const closed = ref(false);
</script>

<template>
  <div v-if="updateWaiting && !closed" class="site-update" role="status">
    <RotateCw :size="18" aria-hidden="true" />
    <span>{{ text('update') }}</span>
    <button type="button" class="site-update__reload" @click="$app.update()">
      {{ text('update.reload') }}
    </button>
    <button
      type="button"
      class="site-update__close"
      :aria-label="text('update.later')"
      @click="closed = true"
    >
      <X :size="16" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.site-update {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: calc(100vw - 2 * var(--page-inset));
  padding: 12px 12px 12px 16px;
  border-radius: 12px;
  background: var(--text);
  color: var(--canvas);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 8px 24px #0003;
  font-size: 14px;
}
.site-update__reload {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: var(--action);
  color: var(--on-action);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.site-update__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.site-update :is(button):focus-visible {
  outline: 2px solid var(--canvas);
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .site-update {
    right: var(--page-inset);
    bottom: 16px;
  }
}
</style>
