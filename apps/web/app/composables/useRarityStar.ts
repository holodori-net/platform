import type { MaybeRefOrGetter } from 'vue';

import { gameIcons, useAssetUrl } from '~/utils/game-assets';

// Browser-only state, shared by every tile: set after mount, never on the
// server.
/** The animation that has loaded and may play, if any. */
const playing = ref<null | string>(null);
/** The animation last asked for. */
let wanted: null | string = null;
let calm: MediaQueryList | undefined;

/** Loads the animation once, then lets every tile play it. */
function want(url: null | string) {
  if (!calm) {
    calm = matchMedia('(prefers-reduced-motion: reduce)');
    calm.addEventListener('change', () => {
      const again = wanted;
      wanted = null;
      want(again);
    });
  }
  if (url === wanted) return;
  wanted = url;
  playing.value = null;
  const saveData =
    (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection?.saveData === true;
  if (!url || calm.matches || saveData) return;
  const image = new Image();
  image.onload = () => {
    if (wanted === url && !calm?.matches) playing.value = url;
  };
  image.src = url;
}

/** Elements watched for being on screen, and what each one tells. */
const watched = new Map<Element, (shown: boolean) => void>();
let screen: IntersectionObserver | undefined;

/** Calls `tell` whenever `el` comes on or goes off screen. */
function watchScreen(el: Element, tell: (shown: boolean) => void) {
  screen ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        watched.get(entry.target)?.(entry.isIntersecting);
      }
    },
    { rootMargin: '50px 0px' },
  );
  watched.set(el, tell);
  screen.observe(el);
  return () => {
    watched.delete(el);
    screen?.unobserve(el);
  };
}

/**
 * The image of one rarity star on a tile: the game's animated star once it
 * has loaded, the still one until then, and the still one for good under
 * `prefers-reduced-motion` or Save-Data (the animation is 1.6 MB), or while
 * the data does not name the animation (`GET /meta`, which the footer loads
 * on every page).
 *
 * Given the element that holds the stars, they move only while it is on
 * screen: every animated image repaints each frame, so a long list's
 * hundreds of stars kept an idle page busy.
 */
export function useRarityStar(target?: MaybeRefOrGetter<Element | null>) {
  const asset = useAssetUrl();
  const { data: meta } = useNuxtData<{ rarityAnimation?: null | string }>(
    'meta',
  );
  const animation = computed(() => asset(meta.value?.rarityAnimation) ?? null);
  const onScreen = ref(target === undefined);
  onMounted(() => {
    watch(animation, want, { immediate: true });
    if (target === undefined) return;
    watch(
      () => toValue(target),
      (el, _old, onCleanup) => {
        onScreen.value = false;
        if (el) onCleanup(watchScreen(el, (shown) => (onScreen.value = shown)));
      },
      { immediate: true, flush: 'post' },
    );
  });
  return computed(() =>
    onScreen.value && playing.value && playing.value === animation.value
      ? playing.value
      : gameIcons.rarityStarStill,
  );
}
