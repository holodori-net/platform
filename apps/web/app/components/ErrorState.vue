<script setup lang="ts">
import { RotateCw } from '@lucide/vue';

/** A page whose data could not be loaded (P1Error): it replaces the page. */
const emit = defineEmits<{ retry: [] }>();
const { t } = useSite();
const { online } = useAppState();
</script>

<template>
  <div class="page-stack">
    <OfflineMissing v-if="!online" @retry="emit('retry')" />
    <div v-else class="error-state" role="alert">
      <RotateCw :size="36" aria-hidden="true" class="error-state__icon" />
      <h1>{{ t('error.title') }}</h1>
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
