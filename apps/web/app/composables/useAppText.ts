import { type AppMessageKey, translateApp } from '~/utils/app-messages';

/** The install, update and offline texts in the current site locale. */
export function useAppText() {
  const { site } = useSite();
  return (key: AppMessageKey, params?: Record<string, number | string>) =>
    translateApp(site.value, key, params);
}
