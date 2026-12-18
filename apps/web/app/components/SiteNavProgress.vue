<script setup lang="ts">
// The bar along the top of the header while a navigation waits for the new
// page (P1NavPending). It starts at 8% and trickles toward 90% on a CSS
// transition, so the browser animates it without a frame loop.
const { phase } = useNavProgress();
const t = useAppText();
/** One frame at the starting width before the trickle runs. */
const running = ref(false);
watch(phase, (now) => {
  running.value = false;
  if (now === 'waiting')
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (phase.value === 'waiting') running.value = true;
      }),
    );
});
</script>

<template>
  <div
    v-if="phase !== 'idle'"
    class="site-nav-progress"
    :class="{
      'site-nav-progress--running': running,
      'site-nav-progress--done': phase === 'done',
    }"
    role="progressbar"
    :aria-label="t('navLoading')"
  />
</template>
