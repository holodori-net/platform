<script setup lang="ts">
import { Check, Minus } from '@lucide/vue';

/**
 * One multi-select row of a filter popover: check box, label, card count.
 * `indeterminate` shows a partly selected group; `bare` shows the count as a
 * plain number, for the dense member grid. An option no card would match
 * is `disabled`, unless it is selected (so it can still be cleared).
 */
const props = defineProps<{
  bare?: boolean;
  checked: boolean;
  count?: number;
  /** No card would match: shown dimmed and not selectable. */
  disabled?: boolean;
  indeterminate?: boolean;
}>();
const emit = defineEmits<{ toggle: [] }>();
const { t } = useSite();
</script>

<template>
  <label
    class="filter-option"
    :class="{
      'filter-option--checked': props.checked,
      'filter-option--mixed': props.indeterminate && !props.checked,
      'filter-option--disabled': props.disabled && !props.checked,
    }"
  >
    <input
      type="checkbox"
      class="hd-sr"
      :checked="props.checked"
      :disabled="props.disabled && !props.checked"
      :indeterminate="props.indeterminate && !props.checked"
      @change="emit('toggle')"
    />
    <span class="filter-option__box" aria-hidden="true">
      <Check v-if="props.checked" :size="14" :stroke-width="3" />
      <Minus v-else-if="props.indeterminate" :size="14" :stroke-width="3" />
    </span>
    <span class="filter-option__label"><slot /></span>
    <span v-if="props.count !== undefined" class="filter-option__count">{{
      props.bare ? props.count : t('filter.cards', { n: props.count })
    }}</span>
  </label>
</template>
