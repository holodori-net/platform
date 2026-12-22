<script setup lang="ts">
/**
 * A page that cannot be drawn offline because its data was never stored
 * (P1OfflineMissing). It asks to be read again when the connection returns.
 */
const { heading = 'h1' } = defineProps<{ heading?: 'h1' | 'h2' }>();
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
    <component :is="heading">{{ text('missing.title') }}</component>
    <p>{{ text('missing.body') }}</p>
    <NuxtLink :to="path('/cards')" class="hd-btn hd-btn--secondary">{{
      text('missing.cards')
    }}</NuxtLink>
  </div>
</template>
