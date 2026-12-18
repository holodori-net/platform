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

/**
 * The image of one rarity star on a tile: the game's animated star once it
 * has loaded, the still one until then, and the still one for good under
 * `prefers-reduced-motion` or Save-Data (the animation is 1.6 MB), or while
 * the data does not name the animation (`GET /meta`, which the footer loads
 * on every page).
 */
export function useRarityStar() {
  const asset = useAssetUrl();
  const { data: meta } = useNuxtData<{ rarityAnimation?: null | string }>(
    'meta',
  );
  const animation = computed(() => asset(meta.value?.rarityAnimation) ?? null);
  onMounted(() => {
    watch(animation, want, { immediate: true });
  });
  return computed(() =>
    playing.value && playing.value === animation.value
      ? playing.value
      : gameIcons.rarityStar,
  );
}
