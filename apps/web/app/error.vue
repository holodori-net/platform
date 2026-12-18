<script setup lang="ts">
import type { NuxtError } from '#app';

/**
 * Any address that leads nowhere, or an error no page caught: the designed
 * not-found (P1NotFound) or error (P1Error) page inside the site's layout.
 */
const props = defineProps<{ error: NuxtError }>();
const d = useCardDetailText();
const notFound = computed(() => props.error.statusCode === 404);

useHead(() => ({
  meta: [{ content: 'noindex', name: 'robots' }],
  title: d(notFound.value ? 'notFound.title' : 'error.title'),
}));

function retry() {
  reloadNuxtApp({ force: true });
}
</script>

<template>
  <NuxtLayout>
    <div class="page-stack">
      <CardDetailState :kind="notFound ? 'notFound' : 'error'" @retry="retry" />
    </div>
  </NuxtLayout>
</template>
