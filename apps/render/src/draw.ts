import type { OgPictureOptions } from '@holodori/og/build';
import type { OgFontRequest } from '@holodori/og/fonts';
import type { OgNode } from '@holodori/og/templates';

import { ogFontRequests } from '@holodori/og/fonts';
import { renderAsync } from '@resvg/resvg-js';
import satori from 'satori';
import sharp from 'sharp';

import type { Font } from './fonts.ts';

// Draws the link preview images natively: satori lays the tree out as SVG
// (text as paths, from the bundled fonts), resvg paints it on a thread of
// libuv's pool, and sharp (libvips with mozjpeg) compresses it.

export interface DrawTimings {
  encodeMs: number;
  layoutMs: number;
  paintMs: number;
}

const elapsed = (start: number) => Math.round(performance.now() - start);

/** Draws a 1200×630 tree, `scale` times as many pixels each way, as a progressive JPEG. */
export async function drawJpeg(
  tree: OgNode,
  options: {
    fonts: (requests: OgFontRequest[]) => Font[];
    quality: number;
    scale: number;
  },
): Promise<{ jpeg: Uint8Array; timings: DrawTimings }> {
  let start = performance.now();
  const svg = await satori(tree as never, {
    fonts: options.fonts(ogFontRequests(tree)),
    height: 630,
    width: 1200,
  });
  const layoutMs = elapsed(start);
  start = performance.now();
  const rendered = await renderAsync(svg, {
    fitTo:
      options.scale === 1
        ? { mode: 'original' }
        : { mode: 'zoom', value: options.scale },
  });
  const paintMs = elapsed(start);
  start = performance.now();
  const jpeg = await sharp(rendered.pixels, {
    raw: { channels: 4, height: rendered.height, width: rendered.width },
  })
    .removeAlpha()
    .jpeg({ mozjpeg: true, progressive: true, quality: options.quality })
    .toBuffer();
  return {
    jpeg: new Uint8Array(jpeg),
    timings: { encodeMs: elapsed(start), layoutMs, paintMs },
  };
}

/**
 * A stored picture as a data URL resvg can paint, scaled down to just
 * cover `fit`: WebP is decoded and handed over as JPEG (opaque art) or PNG
 * (pictures with transparency); other types are passed as they are.
 */
export async function pictureSource(
  bytes: Uint8Array,
  type: string,
  options: OgPictureOptions,
): Promise<string> {
  if (type !== 'image/webp')
    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  let image = sharp(bytes).resize({
    fit: 'outside',
    height: Math.round(options.fit.height),
    width: Math.round(options.fit.width),
    withoutEnlargement: true,
  });
  if (options.tint) {
    const { data, info } = await image
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { alpha, color } = options.tint;
    for (let index = 0; index < data.length; index += 4) {
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = Math.round(data[index + 3]! * alpha);
    }
    image = sharp(data, {
      raw: { channels: 4, height: info.height, width: info.width },
    });
  }
  const out = options.opaque
    ? await image.flatten().jpeg({ quality: 92 }).toBuffer()
    : await image.png({ compressionLevel: 1 }).toBuffer();
  return `data:image/${options.opaque ? 'jpeg' : 'png'};base64,${out.toString('base64')}`;
}
