<script setup lang="ts">
import { Volume2 } from '@lucide/vue';

/**
 * Buttons that narrow a list to one of its categories (P8MemberVoice 2,
 * P8MemberAssetStates 1). Only one is pressed at a time, and pressing it
 * again shows everything.
 */
const props = defineProps<{
  categories: {
    count?: number;
    id: string;
    name: string;
    /** A line of this category is playing: its button carries a mark. */
    playing?: boolean;
  }[];
  chosen?: string;
  label: string;
  /** On phones the buttons are one row that scrolls sideways. */
  scrolls?: boolean;
}>();
defineEmits<{ toggle: [id: string] }>();
const m = useMemberText();

// The chosen one of a page opened with a choice in its address is in view.
const list = ref<HTMLElement>();
onMounted(() => {
  const box = list.value;
  const button = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!props.scrolls || !box || !button) return;
  const from = button.getBoundingClientRect();
  const to = box.getBoundingClientRect();
  box.scrollLeft += from.left - to.left - (to.width - from.width) / 2;
});
</script>

<template>
  <div class="category-buttons" :class="{ 'category-buttons--row': scrolls }">
    <div ref="list" role="group" :aria-label="label">
      <button
        v-for="category in categories"
        :key="category.id"
        type="button"
        :aria-pressed="category.id === chosen"
        @click="$emit('toggle', category.id)"
      >
        {{ category.name }}
        <i v-if="category.count !== undefined">{{ category.count }}</i>
        <Volume2
          v-if="category.playing"
          :size="16"
          role="img"
          :aria-label="m('voices.playing')"
        />
      </button>
    </div>
  </div>
</template>

<style scoped>
.category-buttons {
  container-type: inline-size;
}
.category-buttons > div {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.category-buttons button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
}
.category-buttons i {
  font-style: normal;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.category-buttons svg {
  color: var(--text-brand);
}
@media (hover: hover) {
  .category-buttons button:hover {
    border-color: var(--text-brand);
    background: var(--surface-raised);
  }
}
.category-buttons button[aria-pressed='true'] {
  border-color: var(--action);
  background: var(--brand-subtle);
  color: var(--text-brand);
  font-weight: 700;
}
.category-buttons button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
@container (max-width: 760px) {
  .category-buttons:not(.category-buttons--row) > div {
    gap: 6px;
  }
  .category-buttons:not(.category-buttons--row) button {
    flex: 1 1 auto;
    gap: 4px;
    padding: 0 8px;
  }
  /* The row runs to the edge of the window; the padding holds the focus
     ring, which the scrolling would cut. */
  .category-buttons--row > div {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    margin: -4px calc(-1 * var(--page-inset)) -4px -4px;
    padding: 4px var(--page-inset) 4px 4px;
  }
  .category-buttons--row > div::-webkit-scrollbar {
    display: none;
  }
  .category-buttons--row button {
    flex: none;
  }
}
</style>
