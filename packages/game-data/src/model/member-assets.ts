import type { AssetResolver } from './assets.ts';
import type { LocalizedText } from './localized-text.ts';

import { type GameLocale, gameLocales } from '../language.ts';
import {
  liveSkinWords,
  type LocalizedPicture,
  memberExpressions,
  type memberIconKinds,
  type MemberPicturesPayload,
  type Picture,
} from './member-pages.ts';

/** A stored picture with its small copy (`variant`); null without the picture. */
export function picture(
  resolve: AssetResolver,
  rule: string,
  id: null | string,
  variant?: string,
): null | Picture {
  const image = id === null ? null : resolve(rule, id);
  if (id === null || image === null) return null;
  return {
    image,
    thumbnail: variant === undefined ? null : resolve(rule, id, variant),
  };
}

/**
 * A picture with words in it. The game keeps the Japanese one under the id
 * and the others under `{id}_lang-{locale}`, those it has: a locale without
 * one shows the Japanese.
 */
export function localizedPicture(
  resolve: AssetResolver,
  rule: string,
  id: string,
  variant: string,
): LocalizedPicture | null {
  const every = (wanted?: string): LocalizedText | null => {
    const base = resolve(rule, id, wanted);
    if (base === null) return null;
    return Object.fromEntries(
      gameLocales.map((locale: GameLocale) => [
        locale,
        (locale === 'jpn'
          ? null
          : resolve(rule, `${id}_lang-${locale}`, wanted)) ?? base,
      ]),
    ) as LocalizedText;
  };
  const image = every();
  return image && { image, thumbnail: every(variant) };
}

const present = <T>(values: (null | T)[]): T[] =>
  values.filter((value) => value !== null);

/** The pictures found by the member's asset id alone. */
export function memberPictures(
  resolve: AssetResolver,
  assetId: string,
  /** The asset id of their membership, which two members can share. */
  sharedId: string,
): Pick<
  MemberPicturesPayload,
  'art' | 'faces' | 'icons' | 'liveSkin' | 'room'
> {
  const skin = (rule: string, id: string, variant?: string) =>
    picture(resolve, rule, id, variant);
  const icons: Record<(typeof memberIconKinds)[number], null | Picture> = {
    icon: picture(resolve, 'member-icon', `normal_${assetId}`),
    parkIcon: picture(resolve, 'sd-character', assetId),
    motif: picture(resolve, 'member-motif', `main_${assetId}`),
    motifAlternate: picture(resolve, 'member-motif', `sub_${assetId}`),
    keyChain: picture(resolve, 'member-key', `chain_${assetId}`),
    keyBand: picture(resolve, 'member-key', `band_${assetId}`),
    medal: picture(resolve, 'member-coin', sharedId),
    phone: picture(resolve, 'member-phone', assetId, 'thumb-396'),
  };
  // The file is a large square with the figure somewhere in it; the page
  // needs the figure alone, at its full size.
  const art = resolve('member-art', assetId, 'trim');
  return {
    art: art === null ? null : { image: art, thumbnail: null },
    faces: memberExpressions.flatMap((expression) =>
      present(
        [0, 1].map((n) => {
          const face = picture(
            resolve,
            'member-face',
            `${assetId}_${expression}-0${n}`,
            'thumb-256',
          );
          return face && { ...face, expression, number: n + 1 };
        }),
      ),
    ),
    icons: present(
      Object.entries(icons).map(
        ([kind, icon]) =>
          icon && { ...icon, kind: kind as (typeof memberIconKinds)[number] },
      ),
    ),
    liveSkin: {
      combo: skin('live-skin-text', `combo_${sharedId}`, 'thumb-384'),
      preview: skin('live-skin-preview', sharedId, 'thumb-960'),
      tap: skin('live-skin-tap', `${sharedId}-01`),
      words: present(
        liveSkinWords.map((word) => {
          const found = skin(
            'live-skin-text',
            `judge_${sharedId}-${word}`,
            'thumb-384',
          );
          return found && { ...found, word };
        }),
      ),
    },
    room: picture(resolve, 'member-room', assetId, 'thumb-1024'),
  };
}
