import {
  type MusicMessageKey,
  translateMusic,
} from '@holodori/og/music-messages';

/** The shared music texts in the current site locale. */
export function useMusicText() {
  const { site } = useSite();
  return (key: MusicMessageKey, params?: Record<string, number | string>) =>
    translateMusic(site.value, key, params);
}
