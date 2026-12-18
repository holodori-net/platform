import {
  type MusicListMessageKey,
  translateMusicList,
} from '@holodori/og/music-list-messages';

/** The music list's own texts in the current site locale. */
export function useMusicListText() {
  const { site } = useSite();
  return (key: MusicListMessageKey, params?: Record<string, number | string>) =>
    translateMusicList(site.value, key, params);
}
