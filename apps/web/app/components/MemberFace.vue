<script setup lang="ts">
/**
 * A member's round icon beside words that name them, or, `labelled`, as the
 * only sign of who it is. It loads on the member's colour; without an icon
 * it shows their initial, or the bare colour below 24px. Without a `size`
 * the class on it sets one.
 */
const props = defineProps<{
  color?: null | string;
  icon: null | string;
  labelled?: boolean;
  name: string;
  size?: number;
}>();
const broken = ref(false);
watch(
  () => props.icon,
  () => (broken.value = false),
);
const initial = computed(() =>
  (props.size ?? 0) < 24 ? '' : (Array.from(props.name)[0] ?? ''),
);
const box = computed(() => ({
  backgroundColor: props.color ?? undefined,
  ...(props.size && { height: `${props.size}px`, width: `${props.size}px` }),
}));
</script>

<template>
  <img
    v-if="icon && !broken"
    :key="icon"
    v-img-error="() => (broken = true)"
    :src="icon"
    :alt="labelled ? name : ''"
    loading="lazy"
    decoding="async"
    draggable="false"
    class="member-face pic"
    :class="{ 'pic--tint': color }"
    :style="box"
  />
  <span
    v-else
    class="member-face member-face--blank"
    :class="{ 'member-face--color': color }"
    :role="labelled ? 'img' : undefined"
    :aria-label="labelled ? name : undefined"
    :aria-hidden="labelled ? undefined : true"
    :style="[box, { fontSize: `${(size ?? 0) * 0.45}px` }]"
    >{{ initial }}</span
  >
</template>

<style scoped>
.member-face {
  flex: none;
  display: block;
  border-radius: 99px;
  background-color: var(--surface-sunken);
  object-fit: cover;
}
.member-face--blank {
  display: grid;
  place-items: center;
  background-color: var(--brand-muted);
  color: var(--text);
  font-weight: 700;
  line-height: 1;
}
.member-face--color {
  /* fixed-colour: a white initial on the member's colour. */
  color: #ffffff;
  text-shadow: 0 1px 2px rgb(0 0 0 / 30%);
}
</style>
