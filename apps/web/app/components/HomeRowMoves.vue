<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue';

/**
 * The previous and next buttons of a home row that scrolls sideways (new
 * cards, new songs: P2Home, P2HomeStates). Both rows follow one rule: the
 * buttons show whenever the row runs past its width, on every screen and
 * pointer, each disabled at its end. A press moves the row nine tenths of
 * its width, and the row's snap then lines a tile up with its start.
 */
const props = defineProps<{
  /** What the row shows; the buttons measure again when it changes. */
  items?: unknown;
  /** The scrolling row; none while it loads, as the skeleton has no buttons
   * (P2LoadingHome). */
  row: HTMLElement | null;
}>();
const h = useHomeText();

/** Which ends the row can still scroll towards. */
const more = ref({ next: false, prev: false });
/** Whether the row runs past its width. */
const overflows = ref(false);
function measure() {
  const el = props.row;
  if (!el) {
    overflows.value = false;
    return;
  }
  overflows.value = el.scrollWidth > el.clientWidth + 1;
  more.value = {
    next: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    prev: el.scrollLeft > 1,
  };
}
function move(direction: -1 | 1) {
  const el = props.row;
  if (!el) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollBy({
    behavior: calm ? 'auto' : 'smooth',
    left: direction * el.clientWidth * 0.9,
  });
}

let observer: ResizeObserver | undefined;
function release(el: HTMLElement | null | undefined) {
  el?.removeEventListener('scroll', measure);
  observer?.disconnect();
  observer = undefined;
}
watch(
  () => props.row,
  (el, old) => {
    release(old);
    measure();
    if (!el) return;
    el.addEventListener('scroll', measure, { passive: true });
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
  },
  { flush: 'post', immediate: true },
);
// The tiles can change after the row is there (songs follow the browser's
// clock): the buttons follow.
watch(
  () => props.items,
  () => nextTick(measure),
);
onBeforeUnmount(() => release(props.row));
</script>

<template>
  <span v-show="overflows" class="home-moves">
    <button
      type="button"
      class="home-moves__button"
      :aria-label="h('new.prev')"
      :disabled="!more.prev"
      @click="move(-1)"
    >
      <ChevronLeft :size="18" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="home-moves__button"
      :aria-label="h('new.next')"
      :disabled="!more.next"
      @click="move(1)"
    >
      <ChevronRight :size="18" aria-hidden="true" />
    </button>
  </span>
</template>

<style scoped>
.home-moves {
  display: inline-flex;
  gap: 8px;
  margin-left: 8px;
}
.home-moves__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
@media (hover: hover) {
  .home-moves__button:hover:not(:disabled) {
    background: var(--brand-subtle);
    border-color: var(--brand-muted);
  }
}
.home-moves__button:disabled {
  opacity: 0.45;
  cursor: default;
}
.home-moves__button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
</style>
