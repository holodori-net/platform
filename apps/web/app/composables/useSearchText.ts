import {
  type SearchMessageKey,
  translateSearch,
} from '~/utils/search-messages';

/** The search texts in the current site locale. */
export function useSearchText() {
  const { site } = useSite();
  return (key: SearchMessageKey, params?: Record<string, number | string>) =>
    translateSearch(site.value, key, params);
}
