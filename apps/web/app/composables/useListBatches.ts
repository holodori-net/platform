import type { WatchSource } from 'vue';

/** How many items a long list draws at first and adds each time. */
export const LIST_BATCH = 40;

interface SavedBatch {
  count: number;
  y: number;
}

/**
 * Draws a long list in batches (P1CardsBatchStates, P2MusicBatchStates):
 * the page still has every item, and filters, search and sort act on all
 * of them, but only the first {@link LIST_BATCH} are drawn (the server
 * renders only those). A skeleton row after them is watched, and when it
 * comes within a screen of the viewport the next batch is added, until
 * the list is whole.
 *
 * Changing `resetOn` (filters, search, sort) goes back to the first batch.
 * Leaving the page keeps the drawn count and scroll position in
 * `history.state`, so going back draws as many items and returns there.
 */
export function useListBatches<T>(
  items: () => readonly T[],
  resetOn: WatchSource,
  stateKey: string,
) {
  const count = ref(LIST_BATCH);
  const total = computed(() => items().length);
  const visible = computed(() => items().slice(0, count.value));
  const hasMore = computed(() => count.value < total.value);
  /** True while a batch is being added: the list's aria-busy. */
  const busy = ref(false);
  /** Columns of the grid, to make the skeleton row exactly one row. */
  const columns = ref(1);
  const grid = ref<HTMLElement | null>(null);
  /** The first skeleton of the row after the drawn items. */
  const sentinel = ref<HTMLElement | null>(null);
  /**
   * True while the skeleton row is on screen. The row waits below the
   * drawn items, mostly far out of view, and its sweep would otherwise
   * repaint every frame for as long as the page is open (a quarter of a
   * CPU core on an idle card list): the page pauses it while hidden.
   */
  const skeletonsOnScreen = ref(false);
  /** Skeletons that finish the last row, or fill a new one. */
  const skeletons = computed(() => {
    if (!hasMore.value) return 0;
    const rest = visible.value.length % columns.value;
    return rest ? columns.value - rest : columns.value;
  });

  watch(resetOn, () => {
    count.value = LIST_BATCH;
  });

  if (import.meta.client) {
    const nuxtApp = useNuxtApp();
    const saved = readSaved(stateKey);
    let pendingScroll: null | number = null;
    if (saved) {
      // A page the server rendered must hydrate with the first batch.
      // The router restores the scroll position before the list has its
      // data, so it falls short: scroll again once the items are drawn.
      if (nuxtApp.isHydrating) {
        onMounted(() => {
          count.value = Math.max(LIST_BATCH, saved.count);
          pendingScroll = saved.y;
          restoreScroll();
        });
      } else {
        count.value = Math.max(LIST_BATCH, saved.count);
        pendingScroll = saved.y;
      }
    }
    function restoreScroll() {
      if (pendingScroll === null || !total.value) return;
      const y = pendingScroll;
      pendingScroll = null;
      nextTick(() => window.scrollTo(0, y));
    }
    watch(total, restoreScroll, { immediate: !nuxtApp.isHydrating });

    onBeforeRouteLeave(() => {
      const entry: SavedBatch = { count: count.value, y: window.scrollY };
      history.replaceState({ ...history.state, [stateKey]: entry }, '');
    });

    let adding = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (adding || !entries.some((entry) => entry.isIntersecting)) return;
        if (!hasMore.value) return;
        adding = true;
        busy.value = true;
        // Let the skeleton row show for a frame, then draw the batch.
        requestAnimationFrame(() => {
          count.value = Math.min(count.value + LIST_BATCH, total.value);
          nextTick(() => {
            adding = false;
            busy.value = false;
            // Observing again reports the new skeleton row at once, so a
            // tall screen keeps filling without another scroll.
            const el = sentinel.value;
            if (el) {
              observer.unobserve(el);
              observer.observe(el);
            }
          });
        });
      },
      { rootMargin: '0px 0px 100% 0px' },
    );
    const onScreen = new IntersectionObserver((entries) => {
      const last = entries.at(-1);
      if (last) skeletonsOnScreen.value = last.isIntersecting;
    });
    watch(
      sentinel,
      (el, old) => {
        if (old) {
          observer.unobserve(old);
          onScreen.unobserve(old);
        }
        if (el) {
          observer.observe(el);
          onScreen.observe(el);
        } else {
          skeletonsOnScreen.value = false;
        }
      },
      { flush: 'post' },
    );

    const measure = () => {
      const el = grid.value;
      if (!el) return;
      const tracks = getComputedStyle(el)
        .gridTemplateColumns.split(' ')
        .filter(Boolean).length;
      columns.value = Math.max(1, tracks);
    };
    const resize = new ResizeObserver(measure);
    watch(
      grid,
      (el, old) => {
        if (old) resize.unobserve(old);
        if (el) {
          resize.observe(el);
          measure();
        }
      },
      { flush: 'post' },
    );
    onScopeDispose(() => {
      observer.disconnect();
      onScreen.disconnect();
      resize.disconnect();
    });
  }

  return {
    busy,
    count,
    grid,
    hasMore,
    /** The end-of-list line shows only when more than one batch matched. */
    showEnd: computed(() => !hasMore.value && total.value > LIST_BATCH),
    skeletons,
    skeletonsOnScreen,
    /** Binds the first skeleton of the row (a component or an element). */
    setSentinel(el: unknown) {
      sentinel.value =
        el && typeof el === 'object' && '$el' in el
          ? ((el as { $el: HTMLElement }).$el ?? null)
          : ((el as HTMLElement | null) ?? null);
    },
    total,
    visible,
  };
}

function readSaved(key: string): SavedBatch | undefined {
  const value = (history.state as Record<string, unknown> | null)?.[key];
  if (!value || typeof value !== 'object') return undefined;
  const { count, y } = value as Partial<SavedBatch>;
  return typeof count === 'number' && typeof y === 'number'
    ? { count, y }
    : undefined;
}
