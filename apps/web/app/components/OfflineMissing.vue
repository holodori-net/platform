<script setup lang="ts">
/**
 * A page that cannot be drawn offline because its data was never stored
 * (P1OfflineMissing). It asks to be read again when the connection returns.
 */
const emit = defineEmits<{ retry: [] }>();
const { online } = useAppState();
const { path } = useSite();
const text = useAppText();
watch(online, (now) => {
  if (now) emit('retry');
});
</script>

<template>
  <div class="error-state">
    <h1>{{ text('missing.title') }}</h1>
    <p>{{ text('missing.body') }}</p>
    <NuxtLink :to="path('/cards')" class="hd-btn hd-btn--secondary">{{
      text('missing.cards')
    }}</NuxtLink>
  </div>
</template>
