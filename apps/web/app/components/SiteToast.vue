<script setup lang="ts">
import { Check, CircleAlert } from '@lucide/vue';

/** A short message after something finished (P6AuthStates 4, 6, 7, 9, 10). */
const { toast } = useToast();
let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => toast.value?.id,
  (id) => {
    if (import.meta.server || id === undefined) return;
    clearTimeout(timer);
    timer = setTimeout(() => (toast.value = null), 5000);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <!-- The region stays, so a screen reader hears what appears in it. -->
  <div class="site-toast" role="status">
    <div v-if="toast" :key="toast.id" class="site-toast__box">
      <CircleAlert v-if="toast.failed" :size="16" aria-hidden="true" />
      <Check v-else :size="16" aria-hidden="true" />
      <span>{{ toast.text }}</span>
    </div>
  </div>
</template>

<style scoped>
.site-toast {
  position: fixed;
  inset: auto var(--page-inset) 24px;
  z-index: 40;
  display: flex;
  justify-content: center;
  pointer-events: none;
}
.site-toast__box {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 440px;
  padding: 10px 16px;
  border-radius: 12px;
  /* fixed-colour: dark in both modes, as the design draws it. */
  background: #3e3536;
  color: #ffffff;
  box-shadow: 0 8px 24px #0003;
  font-size: 14px;
  line-height: 24px;
  overflow-wrap: anywhere;
  pointer-events: auto;
}
.site-toast__box svg {
  flex: none;
}
</style>
