<script setup lang="ts">
/**
 * The bloom stage picker: a segmented track of equal buttons, the chosen
 * one raised. Card detail and the compare page share it; it fills the width
 * it is given. Without a model (the skeleton) its buttons are disabled.
 *
 * Callers may set --bloom-chosen (the chosen button's ground, surface by
 * default), --bloom-font-size and --bloom-weight on it.
 */
const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    label?: string;
    /** The highest stage the card has. */
    max: number;
  }>(),
  { disabled: false, label: undefined },
);
const stage = defineModel<number>();
const stages = computed(() =>
  Array.from({ length: props.max + 1 }, (_, index) => index),
);
</script>

<template>
  <div
    class="bloom-stages"
    role="group"
    :aria-label="label"
    :style="{ '--bloom-count': stages.length }"
  >
    <button
      v-for="n in stages"
      :key="n"
      type="button"
      :disabled="disabled"
      :aria-pressed="disabled ? undefined : stage === n"
      @click="stage = n"
    >
      {{ n }}
    </button>
  </div>
</template>

<style scoped>
.bloom-stages {
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(var(--bloom-count), 1fr);
  gap: 2px;
  padding: 2px;
  border-radius: 10px;
  background: var(--surface-sunken);
}
.bloom-stages button {
  min-width: 0;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font-size: var(--bloom-font-size, 14px);
  font-weight: var(--bloom-weight, 500);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
@media (hover: hover) {
  .bloom-stages button:hover:not(:disabled, [aria-pressed='true']) {
    color: var(--text);
  }
}
.bloom-stages button:disabled {
  cursor: default;
}
.bloom-stages button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}
.bloom-stages button[aria-pressed='true'] {
  background: var(--bloom-chosen, var(--surface));
  color: var(--text-brand);
  font-weight: 700;
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 1px 2px #0000001f;
}
</style>
