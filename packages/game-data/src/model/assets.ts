/**
 * Where the pages' images are stored. The asset pipeline stores each output
 * by its content hash and lists the outputs of the rules marked `index` in
 * the tools' `packages/assets/rules.json` by rule, id and variant
 * (`assets/{revisionId}/index.json`). The data build resolves them here
 * once, so the payloads carry the stored path of every image and no reader
 * has to know the naming.
 */

/**
 * Gives the path under the assets domain (`objects/{aa}/{sha256}.{ext}`) of
 * output `variant` (`default` for the main file) of `id` of an index rule,
 * or null when the revision has no such output. The id is the `id` group of
 * the rule's pattern (CDN) or the object name (APK).
 */
export type AssetResolver = (
  rule: string,
  id: string,
  variant?: string,
) => null | string;

/** The resolver of a build without an asset revision. */
export const noAssets: AssetResolver = () => null;

export interface CardImages {
  /** The full illustration at its original size. */
  full: null | string;
  /** The full illustration, 640 px wide. */
  thumbnail: null | string;
  /** The vertical crop. */
  vertical: null | string;
}

export function cardImages(
  resolve: AssetResolver,
  assetId: null | string,
): CardImages {
  const at = (rule: string, variant?: string) =>
    assetId === null ? null : resolve(rule, assetId, variant);
  return {
    full: at('card-full'),
    thumbnail: at('card-full', 'thumb-640'),
    vertical: at('card-vertical'),
  };
}

export interface CostumeImages {
  thumbnail: null | string;
}

export const costumeImages = (
  resolve: AssetResolver,
  assetId: null | string,
): CostumeImages => ({
  thumbnail: assetId === null ? null : resolve('live-outfit', assetId),
});

/** Each image by its rule and the start of its id (`{start}_{assetId}`). */
const memberImageNames = {
  icon: ['member-icon', 'normal'],
  keyChain: ['member-key', 'chain'],
  keyRing: ['member-key', 'ring'],
  keyWiring: ['member-key', 'wiring'],
  motif: ['member-motif', 'main'],
  motifIcon: ['member-motif', 'icon_default_main'],
} as const;

/** A member's icon and the decorations of the member's card pages. */
export type MemberImages = Record<keyof typeof memberImageNames, null | string>;

/** Each image by its rule and the start of its id, as above. */
const themeImageNames = {
  avatar: ['member-icon', 'normal'],
  motifLight: ['member-motif', 'icon_light_main'],
  motifMain: ['member-motif', 'icon_default_main'],
} as const;

/**
 * The site and app icons of a theme (P1Icon), made by the asset pipeline
 * from the logo (rule `member-card-thumb`, by member id): rounded icons of
 * 32, 192 and 512 px, maskable ones, the Apple touch icon and the 64 px
 * header logo, by the variant of the logo they are.
 */
const themeIconVariants = {
  icon32: 'icon-32',
  icon192: 'icon-192',
  icon512: 'icon-512',
  iconApple: 'icon-apple-180',
  iconLogo: 'icon-logo-64',
  iconMaskable192: 'icon-maskable-192',
  iconMaskable512: 'icon-maskable-512',
} as const;

/** The images a member's colour theme uses, its icons included. */
export type ThemeImages = Record<
  'logo' | keyof typeof themeIconVariants | keyof typeof themeImageNames,
  null | string
>;

function named<K extends string, V>(
  names: Readonly<Record<K, V>>,
  path: (value: V) => null | string,
): Record<K, null | string> {
  return Object.fromEntries(
    Object.entries<V>(names).map(([key, value]) => [key, path(value)]),
  ) as Record<K, null | string>;
}

const memberImage =
  (resolve: AssetResolver, assetId: null | string) =>
  ([rule, start]: readonly [string, string]) =>
    assetId === null ? null : resolve(rule, `${start}_${assetId}`);

export const memberImages = (
  resolve: AssetResolver,
  assetId: null | string,
): MemberImages => named(memberImageNames, memberImage(resolve, assetId));

export const themeImages = (
  resolve: AssetResolver,
  assetId: null | string,
): ThemeImages => {
  const logo = (variant?: string) =>
    assetId === null ? null : resolve('member-card-thumb', assetId, variant);
  const images = named(themeImageNames, memberImage(resolve, assetId));
  return {
    avatar: images.avatar,
    logo: logo(),
    motifLight: images.motifLight,
    motifMain: images.motifMain,
    ...named(themeIconVariants, logo),
  };
};

/** `LiveActiveSkillEffect` types that have an icon, by the icon's name. */
export const activeSkillEffectNames: Readonly<Record<number, string>> = {
  1: 'scoreuppermilup',
  2: 'scoreuppermilupbasedonperformance',
  3: 'scoreuppermilupbasedontechnique',
  4: 'scoreuppermilupbasedonsense',
  5: 'scoreupeffectuppermilup',
  6: 'liveactiveskillactivationprobabilityuppermilup',
  7: 'liveactiveskillcooltimeshortenpermilup',
  8: 'liferecovery',
  9: 'judgementenhance',
  10: 'lifereductionnullify',
};

/** `LivePassiveSkillEffect` types that have an icon, by the icon's name. */
export const passiveSkillEffectNames: Readonly<Record<number, string>> = {
  1: 'performanceup',
  2: 'techniqueup',
  3: 'senseup',
  4: 'performanceuppermilup',
  5: 'techniqueuppermilup',
  6: 'senseuppermilup',
  7: 'allparameterup',
  8: 'allparameteruppermilup',
  9: 'lifeup',
  10: 'liveactiveskilleffectuppermilup',
  11: 'liveactiveskillactivationprobabilityuppermilup',
  12: 'liveactiveskillcooltimeshortenpermilup',
  13: 'liverewardquantityuppermilup',
};

/** The icon of each skill effect type that has one, by effect type. */
export interface SkillEffectIcons {
  active: Record<string, string>;
  passive: Record<string, string>;
}

export function skillEffectIcons(resolve: AssetResolver): SkillEffectIcons {
  const icons = (kind: 'active' | 'passive', names: Record<number, string>) =>
    Object.fromEntries(
      Object.entries(names).flatMap(([type, name]) => {
        const path = resolve('skill-icon', `${kind}_${name}`);
        return path === null ? [] : [[type, path]];
      }),
    );
  return {
    active: icons('active', activeSkillEffectNames),
    passive: icons('passive', passiveSkillEffectNames),
  };
}

/** A card's movies and voice line; null where the card has none. */
export interface CardMedia {
  /** The animated illustration before the card's special training. */
  movieFull0: null | string;
  /** The animated illustration after the card's special training. */
  movieFull1: null | string;
  /** The member's signature being written. */
  movieSign: null | string;
  /** The voice line of the card's detail screen. */
  voice: null | string;
}

export function cardMedia(
  resolve: AssetResolver,
  assetId: null | string,
  voiceAssetId: null | string,
): CardMedia {
  const movie = (kind: string) =>
    assetId === null ? null : resolve('card-movie', `${kind}_${assetId}`);
  return {
    movieFull0: movie('full_0'),
    movieFull1: movie('full_1'),
    movieSign: movie('sign'),
    voice: cardVoice(resolve, voiceAssetId),
  };
}

/** The stored path of a card's voice line, by the id of its sound bank. */
export const cardVoice = (
  resolve: AssetResolver,
  voiceAssetId: null | string,
): null | string =>
  voiceAssetId === null ? null : resolve('card-voice', voiceAssetId);

/** Each image by its rule and object name. */
const cardArtworkNames = {
  cardBase: ['card-detail-artwork', 'ui_800_img_card_base_wh_9s'],
  cardOutline: ['card-detail-artwork', 'ui_800_img_card_outline_9s'],
  groupBase: ['common-frames', 'ui_999_lab_unit_base_wh_9s'],
  groupOutline: ['common-frames', 'ui_999_lab_unit_outline_wh_9s'],
  rarityAnimation: ['rarity-animation', 'ef_ui_999_rare_anim_001'],
  ringMask: ['card-detail-artwork', 'ui_800_img_ring_mask'],
  skillActiveBase: ['card-detail-artwork', 'ui_800_thm_skill_active_base'],
  skillActiveLabel: ['card-detail-artwork', 'ui_800_ico_thm_skill_active_txt'],
  skillPassiveBase: ['card-detail-artwork', 'ui_800_thm_skill_passive_base'],
  skillPassiveLabel: [
    'card-detail-artwork',
    'ui_800_ico_thm_skill_passive_txt',
  ],
  skillSpecialBase: ['card-detail-artwork', 'ui_800_thm_skill_sp_base'],
  skillSpecialLabel: ['card-detail-artwork', 'ui_800_ico_thm_skill_sp_txt'],
  titleBase: ['card-detail-artwork', 'ui_800_img_cardname_base_wh_9s'],
  titleGlitter: ['pattern-glitter', 'ui_999_pattern_glitter'],
  titleGlow: ['common-frames', 'ui_999_inwht_b70_a100_9s'],
  titleOutline: ['card-detail-artwork', 'ui_800_img_cardname_outline_9s'],
  titleWave: ['pattern-wave', 'ui_999_pattern_wave_3_wide_wh'],
} as const;

/** The frames, plates, skill tiles and patterns every card page is drawn with. */
export type CardArtwork = Record<keyof typeof cardArtworkNames, null | string>;

export const cardArtworkKinds = Object.keys(
  cardArtworkNames,
) as (keyof typeof cardArtworkNames)[];

export const cardArtwork = (resolve: AssetResolver): CardArtwork =>
  Object.fromEntries(
    cardArtworkKinds.map((kind) => {
      const [rule, id] = cardArtworkNames[kind];
      return [kind, resolve(rule, id)];
    }),
  ) as CardArtwork;

/**
 * `next` where it has a path and `earlier` elsewhere: an image the current
 * revision no longer exports keeps the path it had, which stays stored.
 */
export function keepImages<T extends { [K in keyof T]: null | string }>(
  next: T,
  earlier: Partial<T> | undefined,
): T {
  const kept = { ...next };
  for (const key of Object.keys(next) as (keyof T)[])
    kept[key] = (next[key] ?? earlier?.[key] ?? null) as T[keyof T];
  return kept;
}
