import type { ThemeImages } from './model/assets.ts';
import type { LocalizedNames } from './model/localized-text.ts';

export const defaultThemeId = 'chr-00015';
export const memberThemeCookieName = 'holodori-theme-id';
export const memberThemeFaviconKey = 'site-favicon';
export const memberThemeFaviconPlaceholderUrl =
  '/icons/favicon-placeholder.svg';
export const memberThemeFallbackLogoUrl = '/icons/icon-192.png';

export function getMemberThemeLogoType(source: string): string {
  return source.endsWith('.webp') ? 'image/webp' : 'image/png';
}

export interface MemberTheme {
  assets: {
    avatar: string | null;
    logo: string | null;
    motifLight: string | null;
    motifMain: string | null;
  };
  color1: string;
  color2: string;
  color3: string;
  color4: string;
  id: string;
  /** Paths of the theme's images under the assets domain. */
  images: ThemeImages;
  name: LocalizedNames;
  order: number;
}

const memberAssetRoles = {
  logo: 'img_card_thumb',
  avatar: 'img_chr_icon_normal',
  motifMain: 'img_chr_motif_icon_default_main',
  motifLight: 'img_chr_motif_icon_light_main',
} as const;

export function getMemberThemeAssets(
  assetId: string | null,
): MemberTheme['assets'] {
  const url = (role: keyof typeof memberAssetRoles) => {
    if (!assetId) return null;
    const name =
      role === 'logo'
        ? `${memberAssetRoles[role]}_${assetId}-4-cmmn-0000-00`
        : `${memberAssetRoles[role]}_${assetId}`;
    return `https://assets.holodori.net/cdn/${name}/Texture2D/${name}.webp`;
  };
  return {
    logo: url('logo'),
    avatar: url('avatar'),
    motifMain: url('motifMain'),
    motifLight: url('motifLight'),
  };
}

export function resolveMemberTheme(
  themes: readonly MemberTheme[],
  themeId: string | null | undefined,
): MemberTheme {
  const theme =
    themes.find(({ id }) => id === themeId) ??
    themes.find(({ id }) => id === defaultThemeId);
  if (!theme)
    throw new Error(`Missing default member theme: ${defaultThemeId}`);
  return theme;
}
