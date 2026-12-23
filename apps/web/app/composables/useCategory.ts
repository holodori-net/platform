import type { MaybeRefOrGetter } from 'vue';

/**
 * One category of a list, or all of them when none is chosen (P8MemberVoice,
 * P8MemberGallery). The choice is kept in the address as `param`, which is
 * left out while everything shows.
 */
export function useCategory<Category extends { id: string }>(
  param: string,
  categories: MaybeRefOrGetter<Category[]>,
) {
  const route = useRoute();
  const router = useRouter();
  const chosen = computed(() =>
    toValue(categories).find(({ id }) => id === route.query[param]),
  );
  const shown = computed(() =>
    chosen.value ? [chosen.value] : toValue(categories),
  );
  /** Shows only this category, or all of them when it was the chosen one. */
  function toggle(id: string) {
    const query = { ...route.query };
    if (query[param] === id) delete query[param];
    else query[param] = id;
    void router.replace({ query });
  }
  return { chosen, shown, toggle };
}
