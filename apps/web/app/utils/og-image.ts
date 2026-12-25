import {
  createOgBuilder,
  ogDownloadScale,
  ogQuality,
} from '@holodori/og/build';
import { type ShareImage, shareImageSize } from '@holodori/og/share-image';

import { gameIcons } from './game-assets';
import { canvasBlob, fetchCors, tintedPicture } from './image-export';
import { drawTree } from './og-canvas';

/**
 * Draws an image of `@holodori/og` in the browser at the download's size,
 * from the tree the rendering service would draw. Every image a visitor saves
 * that has such a tree is drawn here; so far that is the card (P1OgDetail,
 * P1OgDetailThemes).
 */

export async function drawOgImage(
  image: ShareImage,
  options: { apiBase: string; assetsBase: string; signal: AbortSignal },
): Promise<Blob> {
  const { signal } = options;
  const urls: string[] = [];
  const read = async (response: Response) => ({
    bytes: new Uint8Array(await response.arrayBuffer()),
    type: response.headers.get('content-type') ?? 'image/webp',
  });
  const builder = createOgBuilder({
    api: <T>(path: string, query: Record<string, string>) =>
      $fetch<T>(path, {
        baseURL: options.apiBase,
        query,
        signal,
      }) as Promise<T>,
    asset: async (path) => {
      const base = options.assetsBase.replace(/\/+$/, '');
      const response = await fetchCors(`${base}/${path}`, signal);
      return response.ok ? read(response) : null;
    },
    file: async (name) => {
      const path =
        name === 'og/rare-star.png' ? gameIcons.rarityStarStill : `/${name}`;
      const response = await fetch(path, { signal });
      return response.ok ? (await read(response)).bytes : undefined;
    },
    picture: async (bytes, type, { tint }) => {
      let blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
      if (tint) {
        const picture = await createImageBitmap(blob);
        const color = `rgb(${tint.color.join(' ')})`;
        blob = await canvasBlob(
          tintedPicture(picture, picture, color, tint.alpha),
          'image/png',
        );
        picture.close();
      }
      const url = URL.createObjectURL(blob);
      urls.push(url);
      return url;
    },
  });
  try {
    const tree = await builder.build(image, ogDownloadScale);
    signal.throwIfAborted();
    return await drawTree(tree, {
      ...shareImageSize,
      quality: ogQuality(image, ogDownloadScale),
      scale: ogDownloadScale,
    });
  } finally {
    for (const url of urls) URL.revokeObjectURL(url);
  }
}
