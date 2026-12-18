import {
  type MusicDetailMessageKey,
  translateMusicDetail,
} from '~/utils/music-detail-messages';

/** The music detail page's texts in the current site locale. */
export function useMusicDetailText() {
  const { site } = useSite();
  return (
    key: MusicDetailMessageKey,
    params?: Record<string, number | string>,
  ) => translateMusicDetail(site.value, key, params);
}
