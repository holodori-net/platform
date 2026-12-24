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

/** A stored picture; null without its file. */
export function picture(
  resolve: AssetResolver,
  rule: string,
  id: null | string,
): null | Picture {
  const image = id === null ? null : resolve(rule, id);
  return image === null ? null : { image };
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
): LocalizedPicture | null {
  const base = resolve(rule, id);
  if (base === null) return null;
  return {
    image: Object.fromEntries(
      gameLocales.map((locale: GameLocale) => [
        locale,
        (locale === 'jpn' ? null : resolve(rule, `${id}_lang-${locale}`)) ??
          base,
      ]),
    ) as LocalizedText,
  };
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
  const skin = (rule: string, id: string) => picture(resolve, rule, id);
  const icons: Record<(typeof memberIconKinds)[number], null | Picture> = {
    icon: picture(resolve, 'member-icon', `normal_${assetId}`),
    parkIcon: picture(resolve, 'sd-character', assetId),
    motif: picture(resolve, 'member-motif', `main_${assetId}`),
    motifAlternate: picture(resolve, 'member-motif', `sub_${assetId}`),
    keyChain: picture(resolve, 'member-key', `chain_${assetId}`),
    keyBand: picture(resolve, 'member-key', `band_${assetId}`),
    medal: picture(resolve, 'member-coin', sharedId),
    phone: picture(resolve, 'member-phone', assetId),
  };
  // The file is a large square with the figure somewhere in it; the page
  // needs the figure alone, at its full size.
  const art = resolve('member-art', assetId, 'trim');
  return {
    art: art === null ? null : { image: art },
    faces: memberExpressions.flatMap((expression) =>
      present(
        [0, 1].map((n) => {
          const face = picture(
            resolve,
            'member-face',
            `${assetId}_${expression}-0${n}`,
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
      combo: skin('live-skin-text', `combo_${sharedId}`),
      preview: skin('live-skin-preview', sharedId),
      tap: skin('live-skin-tap', `${sharedId}-01`),
      words: present(
        liveSkinWords.map((word) => {
          const found = skin('live-skin-text', `judge_${sharedId}-${word}`);
          return found && { ...found, word };
        }),
      ),
    },
    room: picture(resolve, 'member-room', assetId),
  };
}
