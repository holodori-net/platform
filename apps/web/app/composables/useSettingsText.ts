import {
  type SettingsMessageKey,
  translateSettings,
} from '~/utils/settings-messages';

/** The display settings panel's texts in the current site locale. */
export function useSettingsText() {
  const { site } = useSite();
  return (key: SettingsMessageKey, params?: Record<string, number | string>) =>
    translateSettings(site.value, key, params);
}
