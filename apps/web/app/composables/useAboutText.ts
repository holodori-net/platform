import { type AboutMessageKey, translateAbout } from '~/utils/about-messages';

/** The about and changelog pages' texts in the current site locale. */
export function useAboutText() {
  const { site } = useSite();
  return (key: AboutMessageKey, params?: Record<string, number | string>) =>
    translateAbout(site.value, key, params);
}
