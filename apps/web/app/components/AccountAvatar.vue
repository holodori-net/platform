<script setup lang="ts">
import { UserRound } from '@lucide/vue';

/**
 * The picture of a game account: its oshi's icon, or a figure when it has
 * none, the picture fails, or no game data is linked.
 */
const { icon, size } = defineProps<{ icon: null | string; size: number }>();
const broken = ref(false);
watch(
  () => icon,
  () => (broken.value = false),
);
</script>

<template>
  <span
    class="account-avatar"
    :style="{ height: `${size}px`, width: `${size}px` }"
  >
    <img
      v-if="icon && !broken"
      :key="icon"
      v-img-error="() => (broken = true)"
      :src="icon"
      :width="size"
      :height="size"
      alt=""
      class="pic"
    />
    <UserRound v-else :size="Math.round(size / 2)" aria-hidden="true" />
  </span>
</template>

<style scoped>
.account-avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 999px;
  background: var(--surface-sunken);
  color: var(--text-muted);
}
.account-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
