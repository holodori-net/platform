<script setup lang="ts">
import { ArrowLeft, ArrowRight } from '@lucide/vue';

/**
 * The arrow every link to another page ends with, or starts with when it
 * goes back. Chevrons are only for dropdowns and expand/collapse, and
 * external links use the external-link icon instead.
 */
const props = withDefaults(
  defineProps<{ back?: boolean; size?: number; strokeWidth?: number }>(),
  { back: false, size: 16, strokeWidth: 2 },
);
</script>

<template>
  <ArrowLeft
    v-if="props.back"
    :size="props.size"
    :stroke-width="props.strokeWidth"
    aria-hidden="true"
  />
  <ArrowRight
    v-else
    :size="props.size"
    :stroke-width="props.strokeWidth"
    aria-hidden="true"
  />
</template>
