<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue';

import type { CardItem } from '~/utils/api-types';

/**
 * A titled row of cards that scrolls sideways, with buttons that move it a
 * screenful and a link to the whole list. Without cards it is the row's
 * skeleton (P1LoadingHome): four tiles, and a bar for the note.
 */
defineProps<{
  cards: CardItem[] | null;
  /** What follows the title in lighter text, such as a date and a count. */
  note: string;
  /** The time that stands for `{date}` in the note. */
  noteAt?: string;
  title: string;
}>();
const { path } = useSite();
const h = useHomeText();

const row = useTemplateRef<HTMLElement>('row');
/** Which ends the row can still scroll towards. */
const more = ref({ next: false, prev: false });
/** Whether the cards run past the row; the buttons only show when they do. */
const overflows = ref(false);
function measure() {
  const el = row.value;
  if (!el) return;
  overflows.value = el.scrollWidth > el.clientWidth + 1;
  more.value = {
    next: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    prev: el.scrollLeft > 1,
  };
}
function move(direction: -1 | 1) {
  const el = row.value;
  if (!el) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollBy({
    behavior: calm ? 'auto' : 'smooth',
    left: direction * el.clientWidth * 0.9,
  });
}
let observer: ResizeObserver | undefined;
onMounted(() => {
  measure();
  if (row.value && typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(measure);
    observer.observe(row.value);
  }
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <section class="home-row">
    <div class="home-row__head">
      <h2>
        {{ title
        }}<span v-if="cards"
          ><SiteTime v-if="noteAt" :datetime="noteAt" :text="note" /><template
            v-else
            >{{ note }}</template
          ></span
        ><span v-else>&#8203;<i class="sk home-row__sk-note" /></span>
      </h2>
      <div class="home-row__actions">
        <NuxtLink :to="path('/cards')" class="home-row__all"
          >{{ h('new.all') }}<LinkArrow
        /></NuxtLink>
        <button
          v-show="overflows"
          type="button"
          class="home-row__move"
          :aria-label="h('new.prev')"
          :disabled="!more.prev"
          @click="move(-1)"
        >
          <ChevronLeft :size="18" aria-hidden="true" />
        </button>
        <button
          v-show="overflows"
          type="button"
          class="home-row__move"
          :aria-label="h('new.next')"
          :disabled="!more.next"
          @click="move(1)"
        >
          <ChevronRight :size="18" aria-hidden="true" />
        </button>
      </div>
    </div>
    <div ref="row" class="home-row__cards" @scroll.passive="measure">
      <template v-if="cards">
        <!-- The row is at the top of the page: the tiles of the first
             screenful (four at 1440 px) load at once, the first one first,
             as it is the page's largest picture on a phone. -->
        <CardTile
          v-for="(card, i) in cards"
          :key="card.id"
          :card="card"
          :priority="i === 0 ? 'high' : i < 4 ? 'eager' : undefined"
        />
      </template>
      <template v-else>
        <CardTileSkeleton v-for="n in 4" :key="n" />
      </template>
    </div>
  </section>
</template>

<style scoped>
.home-row {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.home-row__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.home-row__head h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.home-row__head h2 span {
  margin-left: 10px;
  font-size: 14px;
  font-weight: 400;
  color: var(--text-muted);
}
.home-row__head h2 .home-row__sk-note {
  display: inline-block;
  width: 90px;
  height: 14px;
  vertical-align: -2px;
}
.home-row__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.home-row__all {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  margin-right: 8px;
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
@media (hover: hover) {
  .home-row__all:hover {
    text-decoration: underline;
  }
}
.home-row__move {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
@media (hover: hover) {
  .home-row__move:hover:not(:disabled) {
    background: var(--brand-subtle);
    border-color: var(--brand-muted);
  }
}
.home-row__move:disabled {
  opacity: 0.45;
  cursor: default;
}
.home-row__move:focus-visible,
.home-row__all:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
/* One row of tiles: the four rows are a tile's art, name, member and stats,
   shared by every tile so they line up. */
.home-row__cards {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 300px;
  grid-template-rows: repeat(4, auto);
  column-gap: 20px;
  overflow-x: auto;
  /* Sideways only: a vertical swipe over the row scrolls the page. */
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  scrollbar-width: thin;
  padding-bottom: 8px;
}
.home-row__cards :deep(.card-tile) {
  margin-bottom: 0;
  scroll-snap-align: start;
}
@media (max-width: 640px) {
  .home-row__cards {
    grid-auto-columns: min(300px, 78vw);
    column-gap: 12px;
  }
}
</style>
