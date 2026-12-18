import type { OgFontRequest } from '@holodori/og/fonts';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** A font as satori reads it. */
export interface Font {
  data: Buffer;
  name: string;
  style: 'italic' | 'normal';
  weight: 400 | 700;
}

/** The file of a font (scripts/fonts.mjs names them so). */
export function fontFile(font: Omit<OgFontRequest, 'text'>): string {
  const style = font.style === 'italic' ? '-italic' : '';
  return `${font.name.replaceAll(' ', '')}-${font.weight}${style}.ttf`;
}

const latin: Omit<OgFontRequest, 'text'>[] = [
  { name: 'Noto Sans', style: 'normal', weight: 400 },
  { name: 'Noto Sans', style: 'normal', weight: 700 },
  { name: 'Noto Sans', style: 'italic', weight: 700 },
];
const cjk: Omit<OgFontRequest, 'text'>[] = [
  { name: 'Noto Sans JP', style: 'normal', weight: 400 },
  { name: 'Noto Sans JP', style: 'normal', weight: 700 },
  { name: 'Noto Sans TC', style: 'normal', weight: 400 },
  { name: 'Noto Sans TC', style: 'normal', weight: 700 },
];

/**
 * The bundled fonts, read once. A tree gets the same font list every time
 * (satori keeps parsed fonts per list): Latin only, or with the Japanese
 * and Chinese ones when its text needs them, as the website loads them.
 */
export async function loadFonts(dir: string) {
  const read = (fonts: Omit<OgFontRequest, 'text'>[]) =>
    Promise.all(
      fonts.map(async (font): Promise<Font> => ({
        ...font,
        data: await readFile(join(dir, fontFile(font))),
      })),
    );
  const [latinFonts, cjkFonts] = await Promise.all([read(latin), read(cjk)]);
  const withCjk = [...latinFonts, ...cjkFonts];
  return (requests: OgFontRequest[]): Font[] =>
    requests.some((request) => request.name !== 'Noto Sans')
      ? withCjk
      : latinFonts;
}
