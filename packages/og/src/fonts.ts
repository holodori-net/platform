import type { OgNode } from './templates.ts';

import { ogText } from './templates.ts';

/** The fonts each language draws with, the first one preferred. */
export const ogFontFamilies = {
  ja: 'Noto Sans JP',
  'zh-Hant': 'Noto Sans TC',
  'zh-Hans': 'Noto Sans SC',
  ko: 'Noto Sans KR',
} as const;

export type OgFontStyle = 'italic' | 'normal';

/** One font a tree is drawn with, and the text it has to cover. */
export interface OgFontRequest {
  name: string;
  style: OgFontStyle;
  /** The characters the font must have (a renderer may load all of them). */
  text: string;
  weight: 400 | 700;
}

/**
 * The fonts a tree is drawn with: Noto Sans for Latin text (and the
 * italic "-net" of the wordmark), and the Japanese, Chinese and Korean
 * ones only when the text has Han, kana or Hangul.
 */
export function ogFontRequests(tree: OgNode): OgFontRequest[] {
  const text = ogText(tree) + 'holodori';
  const wanted: OgFontRequest[] = [
    { name: 'Noto Sans', style: 'normal', text, weight: 400 },
    { name: 'Noto Sans', style: 'normal', text, weight: 700 },
    { name: 'Noto Sans', style: 'italic', text: '-net', weight: 700 },
  ];
  // Han, kana and Hangul need the CJK fonts; Latin alone does not.
  if (/[^\u0000-ɏ -⁯]/.test(text))
    for (const name of Object.values(ogFontFamilies))
      wanted.push(
        { name, style: 'normal', text, weight: 400 },
        { name, style: 'normal', text, weight: 700 },
      );
  return wanted;
}
