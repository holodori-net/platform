import {
  type CardDetailMessageKey,
  translateCardDetail,
} from '@holodori/og/card-detail-messages';

/** The card detail page's texts in the current site locale. */
export function useCardDetailText() {
  const { site } = useSite();
  return (
    key: CardDetailMessageKey,
    params?: Record<string, number | string>,
  ) => translateCardDetail(site.value, key, params);
}
