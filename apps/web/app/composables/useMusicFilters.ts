import {
  type MusicFilters,
  musicFiltersQuery,
  parseMusicFilters,
} from '~/utils/music-list';

type ListKey = 'cat' | 'chart' | 'chr' | 'mv' | 'obtain' | 'singer' | 'stream';

/** The music list filters, read from and written to the URL query. */
export function useMusicFilters() {
  const route = useRoute();
  const router = useRouter();
  const filters = computed(() => parseMusicFilters(route.query));
  function update(patch: Partial<MusicFilters>) {
    return router.replace({
      query: musicFiltersQuery({ ...filters.value, ...patch }),
    });
  }
  function toggle<K extends ListKey>(key: K, value: MusicFilters[K][number]) {
    const current = filters.value[key] as (typeof value)[];
    update({
      [key]: current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    });
  }
  return { filters, toggle, update };
}
