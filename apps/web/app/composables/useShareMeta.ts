import {
  type ShareImage,
  shareImageAddress,
  shareImageSize,
} from '@holodori/og/share-image';
import {
  type ShareMessageKey,
  translateShare,
} from '@holodori/og/share-messages';

import { seoLinks } from '~/utils/seo';

interface Meta {
  counts?: { cards: number; members: number };
  masterVersion: string;
}

export interface ShareMeta {
  /** Also the meta description; none leaves both out. */
  description?: null | string;
  /** The preview image; the site's own image when left out. */
  image?: { alt: string; image: ShareImage };
  /** Keeps search engines away (compare, search, not found). */
  noindex?: boolean;
  /** The page title, without the site name. */
  title?: string;
  /**
   * The page address with the query that makes it what it is (compare,
   * search); the path alone when left out, none for a missing page.
   */
  url?: null | string;
}

/** The address of a drawn image, named after the versions it depends on. */
export function useShareImageUrl() {
  const config = useRuntimeConfig();
  const { data: meta } = useApi<Meta>('meta', '/meta');
  return (image: ShareImage): string =>
    new URL(
      shareImageAddress(image, {
        app: config.public.appVersion,
        data: meta.value?.masterVersion,
      }),
      config.public.ogBase,
    ).href;
}

/**
 * The page's title and its link preview (P1SharePreview): og:title is the
 * <title>, og:description the meta description, and the image is drawn by
 * the server for cards, members and comparisons.
 */
export function useShareMeta(
  meta: (data: { counts: Meta['counts'] | null }) => ShareMeta,
) {
  const { site, t } = useSite();
  const route = useRoute();
  const config = useRuntimeConfig();
  const { data: dataMeta } = useApi<Meta>('meta', '/meta');
  const imageUrl = useShareImageUrl();
  const absolute = (path: string) => new URL(path, config.public.siteUrl).href;

  const page = computed(() => meta({ counts: dataMeta.value?.counts ?? null }));
  const resolved = computed(() => {
    const value = page.value;
    const title = value.title
      ? `${value.title} | holodori-net`
      : 'holodori-net';
    const image = value.image ?? {
      alt: t('home.lead'),
      image: { kind: 'site', site: site.value } satisfies ShareImage,
    };
    return {
      description: value.description ?? null,
      image: imageUrl(image.image),
      imageAlt: image.alt,
      noindex: value.noindex ?? false,
      // Pages kept out of search results have no address to keep.
      seo: value.noindex
        ? null
        : seoLinks(route.path, new URL(config.public.siteUrl).origin),
      title,
      url: value.url === null ? null : absolute(value.url ?? route.path),
    };
  });

  useHead(() => ({
    link: resolved.value.seo
      ? [
          {
            href: resolved.value.seo.canonical,
            key: 'canonical',
            rel: 'canonical' as const,
          },
          ...resolved.value.seo.alternates.map(({ href, hreflang }) => ({
            href,
            hreflang,
            key: `alternate-${hreflang}`,
            rel: 'alternate' as const,
          })),
        ]
      : [],
    meta: resolved.value.noindex
      ? [{ content: 'noindex', key: 'robots', name: 'robots' }]
      : [],
    title: page.value.title,
  }));
  useSeoMeta({
    description: () => resolved.value.description ?? undefined,
    ogDescription: () => resolved.value.description ?? undefined,
    ogImage: () => resolved.value.image,
    ogImageAlt: () => resolved.value.imageAlt,
    ogImageHeight: shareImageSize.height,
    ogImageType: 'image/jpeg',
    ogImageWidth: shareImageSize.width,
    ogTitle: () => resolved.value.title,
    ogUrl: () => resolved.value.url ?? undefined,
    twitterImageAlt: () => resolved.value.imageAlt,
  });
}

/** The link preview texts in the current site locale. */
export function useShareText() {
  const { site } = useSite();
  return (key: ShareMessageKey, params?: Record<string, number | string>) =>
    translateShare(site.value, key, params);
}
