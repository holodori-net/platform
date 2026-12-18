import { type HomeMessageKey, translateHome } from '~/utils/home-messages';

/** The home page's texts in the current site locale. */
export function useHomeText() {
  const { site } = useSite();
  return (key: HomeMessageKey, params?: Record<string, number | string>) =>
    translateHome(site.value, key, params);
}
