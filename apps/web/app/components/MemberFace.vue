<script setup lang="ts">
/**
 * A member's round icon beside words that name them, or, `labelled`, as the
 * only sign of who it is. Without an icon it shows their initial.
 */
const props = defineProps<{
  icon: null | string;
  labelled?: boolean;
  name: string;
  size: number;
}>();
const broken = ref(false);
watch(
  () => props.icon,
  () => (broken.value = false),
);
const initial = computed(() => Array.from(props.name)[0] ?? '');
</script>

<template>
  <img
    v-if="icon && !broken"
    v-img-error="() => (broken = true)"
    :src="icon"
    :alt="labelled ? name : ''"
    :width="size"
    :height="size"
    loading="lazy"
    class="member-face"
  />
  <span
    v-else
    class="member-face member-face--blank"
    :role="labelled ? 'img' : undefined"
    :aria-label="labelled ? name : undefined"
    :aria-hidden="labelled ? undefined : true"
    :style="{
      fontSize: `${size * 0.45}px`,
      height: `${size}px`,
      width: `${size}px`,
    }"
    >{{ initial }}</span
  >
</template>

<style scoped>
.member-face {
  flex: none;
  display: block;
  border-radius: 99px;
}
.member-face--blank {
  display: grid;
  place-items: center;
  background: var(--brand-muted);
  color: var(--text);
  font-weight: 700;
  line-height: 1;
}
</style>
