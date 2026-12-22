<script setup lang="ts">
import { RotateCw } from '@lucide/vue';

/**
 * A page whose data could not be loaded (P1Error): it replaces the page, or
 * what is under its introduction, which has the `h1` (P2HomeHero 5).
 */
const { heading = 'h1' } = defineProps<{ heading?: 'h1' | 'h2' }>();
const emit = defineEmits<{ retry: [] }>();
const { t } = useSite();
const { online } = useAppState();
</script>

<template>
  <div class="page-stack">
    <OfflineMissing v-if="!online" :heading="heading" @retry="emit('retry')" />
    <div v-else class="error-state" role="alert">
      <RotateCw :size="36" aria-hidden="true" class="error-state__icon" />
      <component :is="heading">{{ t('error.title') }}</component>
      <p>{{ t('error.unavailable') }}</p>
      <button
        type="button"
        class="hd-btn hd-btn--primary"
        @click="emit('retry')"
      >
        {{ t('error.retry') }}
      </button>
    </div>
  </div>
</template>
