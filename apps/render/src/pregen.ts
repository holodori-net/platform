import type { CardItem, MembersResponse } from '@holodori/og/api';
import type { MusicItem } from '@holodori/og/music';
import type { ShareImage } from '@holodori/og/share-image';

import { gameLocales, siteLocales } from '@holodori/game-data/language';
import { isReleased, newestMusic } from '@holodori/og/music';

/**
 * Every fixed link preview of one data version: the site image per site
 * locale, and per site and game locale the card list, the member list, the
 * music list (named after its newest song, as the page names it), each
 * released song, each card and each playable member. Compare images and downloads depend on
 * the visitor's choice and are drawn on request.
 */
export async function fixedImages(
  api: <T>(path: string, query: Record<string, string>) => Promise<T>,
  now: number,
): Promise<ShareImage[]> {
  const images: ShareImage[] = siteLocales.map((site) => ({
    kind: 'site',
    site,
  }));
  for (const game of gameLocales) {
    const [cards, members, music] = await Promise.all([
      api<{ cards: CardItem[] }>('/cards', { fields: 'cards', game }),
      api<MembersResponse>('/members', { game }),
      api<{ music: MusicItem[] }>('/music', { game }),
    ]);
    const released = music.music.filter((song) => isReleased(song, now));
    const latest = newestMusic(released, 1).songs[0]?.id;
    for (const site of siteLocales) {
      images.push(
        { game, kind: 'cards', site },
        { game, kind: 'members', site },
      );
      if (latest) images.push({ game, kind: 'music', latest, site });
      for (const song of released)
        images.push({ game, id: song.id, kind: 'song', site });
      for (const card of cards.cards)
        images.push({ game, id: card.id, kind: 'card', site });
      for (const member of members.members)
        if (member.isPlayable !== false)
          images.push({ game, id: member.id, kind: 'member', site });
    }
  }
  return images;
}

export interface PregenSummary {
  drawn: number;
  existing: number;
  failed: number;
  images: number;
  masterVersion: string;
  ms: number;
}

/**
 * Runs `prepare` for every image, `workers` at a time; failures are counted,
 * not fatal. `keys` names the images that are in the store now.
 */
export async function pregen(
  deps: {
    log(
      level: 'error' | 'info',
      msg: string,
      fields: Record<string, unknown>,
    ): void;
    prepare(
      image: ShareImage,
    ): Promise<{ key: string; source: 'drawn' | 'store' }>;
  },
  options: { images: ShareImage[]; masterVersion: string; workers: number },
): Promise<{ keys: string[]; summary: PregenSummary }> {
  const started = performance.now();
  const keys = new Set<string>();
  const summary = {
    drawn: 0,
    existing: 0,
    failed: 0,
    images: options.images.length,
    masterVersion: options.masterVersion,
  };
  let next = 0;
  const worker = async () => {
    while (next < options.images.length) {
      const image = options.images[next++]!;
      try {
        const { key, source } = await deps.prepare(image);
        keys.add(key);
        if (source === 'drawn') summary.drawn++;
        else summary.existing++;
      } catch (error) {
        summary.failed++;
        deps.log('error', 'pregen image failed', {
          error: error instanceof Error ? error.message : String(error),
          image,
        });
      }
      const done = summary.drawn + summary.existing + summary.failed;
      if (done % 100 === 0)
        deps.log('info', 'pregen progress', { ...summary, done });
    }
  };
  await Promise.all(Array.from({ length: options.workers }, worker));
  return {
    keys: [...keys].sort(),
    summary: { ...summary, ms: Math.round(performance.now() - started) },
  };
}
