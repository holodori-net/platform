import { type SitemapIds, sitemapXml } from '../../app/utils/seo';

interface Listed {
  masterVersion: string;
}

/** The last sitemap drawn, for the data version it was drawn from. */
let drawn: null | { version: string; xml: string } = null;

/**
 * The sitemap of every card, member and song page and the fixed pages, drawn
 * from the data that is live, so a data release updates it by itself.
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event);
  const read = { baseURL: config.apiInternal, retry: 1, timeout: 10_000 };
  const { masterVersion } = await $fetch<Listed>('/meta', read);
  if (drawn?.version !== masterVersion) {
    const query = { game: 'jpn' };
    const [cards, members, music] = await Promise.all([
      $fetch<Listed & { cards: { id: string }[] }>('/cards', {
        ...read,
        query,
      }),
      $fetch<Listed & { members: { id: string; isPlayable?: boolean }[] }>(
        '/members',
        { ...read, query },
      ),
      $fetch<Listed & { music: { id: string }[] }>('/music', {
        ...read,
        query,
      }),
    ]);
    const ids: SitemapIds = {
      cards: cards.cards.map((card) => card.id),
      // Members who cannot be played have no page (members/index.vue).
      members: members.members
        .filter((member) => member.isPlayable !== false)
        .map((member) => member.id),
      music: music.music.map((song) => song.id),
    };
    drawn = {
      version: cards.masterVersion,
      xml: sitemapXml(new URL(config.public.siteUrl).origin, ids),
    };
  }
  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8');
  setHeader(event, 'Cache-Control', 'public, max-age=3600');
  return drawn.xml;
});
