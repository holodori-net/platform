<script setup lang="ts">
import { Clock } from '@lucide/vue';

import { formatDateTime } from '@holodori/og/date-format';

/**
 * The bar under the header while the browser is offline (P1OfflineCached):
 * it says how old the data shown is. It goes when the connection returns.
 */
const { online } = useAppState();
const text = useAppText();
const { data: meta } = useNuxtData<{ builtAt?: string }>('meta');

// The date of the data is remembered in the browser: a page drawn offline
// from stored data has not read `/meta`.
const stored = 'hd_data_built';
const builtAt = ref<null | string>(null);
onMounted(() => {
  watch(
    () => meta.value?.builtAt,
    (now) => {
      if (now) localStorage.setItem(stored, now);
      builtAt.value = now ?? localStorage.getItem(stored);
    },
    { immediate: true },
  );
});
const date = computed(() => {
  const built = builtAt.value ? new Date(builtAt.value) : null;
  return built && !Number.isNaN(built.getTime()) ? formatDateTime(built) : null;
});
</script>

<template>
  <div v-if="!online" class="site-offline" role="status">
    <div class="site-offline__inner">
      <Clock :size="16" aria-hidden="true" />
      {{ date ? text('offline.dated', { date }) : text('offline') }}
    </div>
  </div>
</template>

<style scoped>
.site-offline {
  border-bottom: 1px solid var(--border);
  background: var(--surface-sunken);
  font-size: 13px;
}
.site-offline__inner {
  max-width: var(--content-max);
  margin: 0 auto;
  padding: 8px var(--page-inset);
  display: flex;
  align-items: center;
  gap: 8px;
}
.site-offline__inner svg {
  flex: none;
}
</style>
