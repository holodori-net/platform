import type { GameLocale, SiteLocale } from '@holodori/game-data/language';

import { buildConnectGraphGrid } from '@holodori/game-data/model/cards/connect-graph';

import type { CardItem, MembersResponse } from './api.ts';
import type { CardDetail, SkillTables } from './card-detail.ts';
import type { MusicItem } from './music.ts';
import type { OgTheme, ShareImage } from './share-image.ts';

import { translateCardDetail } from './card-detail-messages.ts';
import { skillEffectTypes, skillTextSegments } from './card-detail.ts';
import {
  cardShareGrowth,
  cardShareObtain,
  latestShareCards,
  shareDate,
  shareNumber,
} from './card-share.ts';
import { ogFontFamilies } from './fonts.ts';
import { type MessageKey, translate } from './messages.ts';
import { translateMusicList } from './music-list-messages.ts';
import { translateMusic } from './music-messages.ts';
import {
  difficulties,
  formatBpm,
  formatInteger,
  formatLength,
  isReleased,
  type MusicDetailResponse,
  newestMusic,
} from './music.ts';
import {
  defaultOgPalettes,
  type OgPalette,
  ogPalette,
  type ThemesResponse,
} from './palette.ts';
import { translateShare } from './share-messages.ts';
import {
  cardOg,
  type CardOgRow,
  cardsOg,
  compareOg,
  connectGridSvg,
  memberOg,
  membersOg,
  musicOgLayout,
  type OgNode,
  type OgTextRun,
  siteOg,
  songOg,
} from './templates.ts';

// The link preview images (P1SharePreview) as element trees: what each one
// shows, read from the API and the asset domain. Drawing them is the job of the
// rendering service, or of the browser for the card download.

/** The specialization circles' colours (P1Detail, P1OgDetail). */
const specColors = {
  performance: '#ff3bc8',
  sense: '#ffac1c',
  technique: '#3b89ff',
} as const;

interface GameIcons {
  attribute: Record<'cute' | 'happy' | 'pure', string | undefined>;
  attributeByType: Record<number, string | undefined>;
  star: null | string;
  stat: Record<'performance' | 'sense' | 'technique', string | undefined>;
  /** The stat icons as the game draws them, white, for the circles. */
  statWhite: Record<'performance' | 'sense' | 'technique', string | undefined>;
}

export interface OgPictureOptions {
  /** The box the picture covers, in output pixels. */
  fit: { height: number; width: number };
  /** Whether the picture can be drawn without its transparency. */
  opaque: boolean;
  /** Paints every pixel this color, at this share of its own opacity. */
  tint?: { alpha: number; color: [number, number, number] };
}

/**
 * What the builder reads, and how it turns pictures into image sources:
 * the rendering service and the browser, which draws the card download,
 * each bring their own.
 */
export interface OgBuildDeps {
  /**
   * Reads an API path (`/cards`, `/members`, …) with the query given, the
   * game locale included. A missing item rejects with `statusCode` 404.
   */
  api<T>(path: string, query: Record<string, string>): Promise<T>;
  /** A file of the asset domain by its path; null when it is missing. */
  asset(path: string): Promise<null | { bytes: Uint8Array; type: string }>;
  /**
   * A file the website carries: `icon-192.png` and `game/*.webp` (its
   * public files) and `og/rare-star.png`; undefined when it is missing.
   */
  file(name: string): Promise<Uint8Array | undefined>;
  /** A picture scaled to cover `fit`, as a source the renderer draws. */
  picture(
    bytes: Uint8Array,
    type: string,
    options: OgPictureOptions,
  ): Promise<string>;
}

/** An image that cannot be drawn: 404 for a missing item, 400 for a bad pick. */
export class OgError extends Error {
  readonly statusCode: 400 | 404;
  constructor(statusCode: 400 | 404) {
    super(statusCode === 404 ? 'Not found' : 'Bad request');
    this.statusCode = statusCode;
  }
}

/**
 * How much larger the download is drawn than a link preview. Every picture
 * it uses (card art 2048 wide, skill and game icons) has at least twice
 * the pixels it is drawn at, so 2× stays sharp; more would blow icons up.
 */
export const ogDownloadScale = 2;

/**
 * The JPEG quality an image is compressed at. Flat colors and text keep
 * their edges better at a higher quality, and still come out small; images
 * with card art do not need it, except in the download, which is kept to
 * look at.
 */
export function ogQuality(image: ShareImage, scale = 1): number {
  return image.kind === 'site' || image.kind === 'member' || scale > 1
    ? 90
    : 82;
}

/** The game's difficulty colours (P2OgMusicDetail's row edges). */
const songDifficultyColors = {
  easy: '#4fdb95',
  expert: '#9a93ff',
  hard: '#fd93b6',
  normal: '#ffbb54',
} as const;

/** The category pills' colours (P2OgMusicDetail). */
const songCategoryColors = {
  cover: { background: '#ffe8c1', color: '#86560a' },
  original: { background: '#d6f4ff', color: '#1d6a86' },
} as const;

/** Builds the element tree of each link preview image (P1SharePreview). */
export function createOgBuilder(deps: OgBuildDeps) {
  const gameIconCache = new Map<string, Promise<GameIcons>>();
  /**
   * The game icons the site serves (public/game): attributes, the stat
   * marks in the muted text color, and the rarity star, whose public file
   * is animated, as a still (og/rare-star.png).
   */
  function gameIcons(scale: number, mode: OgTheme['mode']): Promise<GameIcons> {
    const cacheKey = `${scale}-${mode}`;
    const cached = gameIconCache.get(cacheKey);
    if (cached) return cached;
    const icons = (async () => {
      const load = async (
        name: string,
        size: number,
        tint?: OgPictureOptions['tint'],
      ) => {
        const bytes = await deps.file(`game/${name}`);
        if (!bytes) return undefined;
        return deps.picture(bytes, 'image/webp', {
          fit: { height: size * scale, width: size * scale },
          opaque: false,
          ...(tint ? { tint } : {}),
        });
      };
      // The page draws the stat marks in the text colour: black at 70%, or
      // white on a dark theme.
      const channel = mode === 'dark' ? 255 : 0;
      const mark = {
        alpha: 0.7,
        color: [channel, channel, channel] as [number, number, number],
      };
      const [
        cute,
        pure,
        happy,
        performance,
        technique,
        sense,
        whitePerformance,
        whiteTechnique,
        whiteSense,
        star,
      ] = await Promise.all([
        load('attr_cute.webp', 26),
        load('attr_pure.webp', 26),
        load('attr_happy.webp', 26),
        load('stat_performance.webp', 17, mark),
        load('stat_technique.webp', 17, mark),
        load('stat_sense.webp', 17, mark),
        load('stat_performance.webp', 13),
        load('stat_technique.webp', 13),
        load('stat_sense.webp', 13),
        deps.file('og/rare-star.png'),
      ]);
      return {
        attribute: { cute, happy, pure },
        attributeByType: { 1: cute, 2: pure, 3: happy },
        star: star
          ? await deps.picture(star, 'image/png', {
              fit: { height: 26 * scale, width: 26 * scale },
              opaque: false,
            })
          : null,
        stat: { performance, sense, technique },
        statWhite: {
          performance: whitePerformance,
          sense: whiteSense,
          technique: whiteTechnique,
        },
      };
    })();
    gameIconCache.set(cacheKey, icons);
    icons.catch(() => gameIconCache.delete(cacheKey));
    return icons;
  }

  const discCache = new Map<string, Promise<string | undefined>>();
  /** The disc icon (public/game/ico_disc.webp) in the category's colour. */
  function songCategoryIcon(
    category: keyof typeof songCategoryColors,
    scale: number,
  ): Promise<string | undefined> {
    const key = `${category}-${scale}`;
    let cached = discCache.get(key);
    if (!cached) {
      cached = (async () => {
        const bytes = await deps.file('game/ico_disc.webp');
        if (!bytes) return undefined;
        const hex = songCategoryColors[category].color;
        const color = [1, 3, 5].map((index) =>
          parseInt(hex.slice(index, index + 2), 16),
        ) as [number, number, number];
        return deps.picture(bytes, 'image/webp', {
          fit: { height: 18 * scale, width: 18 * scale },
          opaque: false,
          tint: { alpha: 1, color },
        });
      })();
      discCache.set(key, cached);
      cached.catch(() => discCache.delete(key));
    }
    return cached;
  }

  let icon: Promise<{ src: string }> | undefined;
  /** The site icon in its default theme (icon-192.png), as a data URL. */
  function siteIcon() {
    icon ??= (async () => {
      const bytes = await deps.file('icon-192.png');
      if (!bytes) throw new Error('Missing site file icon-192.png');
      return {
        src: await deps.picture(bytes, 'image/png', {
          fit: { height: 192, width: 192 },
          opaque: false,
        }),
      };
    })();
    icon.catch(() => (icon = undefined));
    return icon;
  }

  /**
   * A theme's colours (rules-sharecolours): the member's tokens from
   * `GET /themes`, the site's own for no member, an unknown one or when the
   * themes cannot be read.
   */
  async function themePalette(
    theme: OgTheme,
    game: string,
  ): Promise<OgPalette> {
    if (!theme.member) return defaultOgPalettes[theme.mode];
    const themes = await deps
      .api<ThemesResponse>('/themes', { game })
      .catch(() => null);
    const tokens = themes?.themes[theme.member]?.[theme.mode];
    return tokens
      ? ogPalette(tokens, theme.mode)
      : defaultOgPalettes[theme.mode];
  }

  /**
   * The site icon of a member's theme (P1Icon: their 4★ card thumbnail), as
   * the header shows it while their theme is on; the default one when the
   * member or their icon cannot be read.
   */
  async function themeIcon(
    member: null | string,
    game: string,
    scale: number,
  ): Promise<string> {
    const fallback = async () => (await siteIcon()).src;
    if (!member) return fallback();
    const detail = await deps
      .api<{
        theme?: null | {
          images?: {
            icon192?: null | string;
            iconLogo?: null | string;
            logo?: null | string;
          };
        };
      }>(`/members/${encodeURIComponent(member)}`, { game })
      .catch(() => null);
    const images = detail?.theme?.images;
    const path = images?.icon192 ?? images?.iconLogo ?? images?.logo;
    const asset = path ? await deps.asset(path).catch(() => null) : null;
    if (!asset) return fallback();
    return deps.picture(asset.bytes, asset.type, {
      fit: { height: 72 * scale, width: 72 * scale },
      opaque: false,
    });
  }

  async function build(image: ShareImage, scale = 1): Promise<OgNode> {
    const icon = await siteIcon();
    const site = image.site;
    if (image.kind === 'site')
      return siteOg({
        fontFamily: ogFontFamily(site, null),
        icon: icon.src,
        tagline: translate(site, 'home.lead'),
      });
    const api = <T>(path: string, query: Record<string, string> = {}) =>
      deps.api<T>(path, { ...query, game: image.game });
    const picture = async (
      path: null | string | undefined,
      opaque: boolean,
      fit: { height: number; width: number },
    ) => {
      if (!path) return null;
      const asset = await deps.asset(path);
      if (!asset) return null;
      return {
        src: await deps.picture(asset.bytes, asset.type, {
          fit: { height: fit.height * scale, width: fit.width * scale },
          opaque,
        }),
      };
    };
    const family = ogFontFamily(site, image.game);

    if (image.kind === 'cards') {
      const list = await api<{ cards: CardItem[] }>('/cards', {
        fields: 'cards',
      });
      const latest = latestShareCards(list.cards);
      const arts = await Promise.all(
        latest.cards.map(async ({ card, isNew }) => ({
          isNew,
          src:
            (
              await picture(card.images?.full, true, {
                height: 191,
                width: 340,
              })
            )?.src ?? null,
        })),
      );
      return cardsOg({
        added: latest.batch
          ? translateShare(site, 'cards.added', {
              date: shareDate(latest.batch.addedAt),
              n: latest.batch.count,
            })
          : null,
        cards: arts,
        fontFamily: family,
        icon: icon.src,
        lead: translateShare(site, 'cards.total', {
          n: list.cards.filter((card) => !card.removedAt).length,
        }),
        title: translate(site, 'cards.title'),
      });
    }

    if (image.kind === 'music') {
      const list = await api<{ music: MusicItem[] }>('/music');
      const now = Date.now();
      const released = list.music.filter((song) => isReleased(song, now));
      const latest = newestMusic(released);
      const jackets = await Promise.all(
        latest.songs.map(
          async (song) =>
            (
              await picture(
                song.images.jacketThumbnail,
                true,
                musicOgLayout.tile,
              )
            )?.src ?? null,
        ),
      );
      return cardsOg(
        {
          added: latest.batch
            ? translateShare(site, 'music.added', {
                date: shareDate(latest.batch.releasedAt),
                n: latest.batch.count,
              })
            : null,
          cards: jackets.map((src) => ({ isNew: false, src })),
          fontFamily: family,
          icon: icon.src,
          lead: translateShare(site, 'music.total', { n: released.length }),
          title: translateMusicList(site, 'title'),
        },
        musicOgLayout,
      );
    }

    if (image.kind === 'song') {
      const [detail, roster] = await Promise.all([
        api<MusicDetailResponse>(
          `/music/${encodeURIComponent(image.id)}`,
        ).catch((error: unknown) => {
          if ((error as { statusCode?: number }).statusCode === 404) notFound();
          throw error;
        }),
        api<MembersResponse>('/members').catch(() => null),
      ]);
      const song = detail.music;
      const byId = new Map(
        (roster?.members ?? []).map((member) => [member.id, member]),
      );
      const singers = song.characterIds.map((id) => byId.get(id));
      const [jacket, disc, ...avatars] = await Promise.all([
        picture(song.images.jacketThumbnail, true, { height: 508, width: 508 }),
        songCategoryIcon(song.category, scale),
        ...singers
          .slice(0, 5)
          .map((member) =>
            picture(member?.images?.icon, false, { height: 38, width: 38 }),
          ),
      ]);
      const music = (key: Parameters<typeof translateMusic>[1]) =>
        translateMusic(site, key);
      const bpm = formatBpm(song.bpm);
      const nps = (value: number) => String(Number(value.toFixed(2)));
      return songOg({
        bpm: bpm ? { label: 'BPM', value: bpm.replace(/^BPM\s*/, '') } : null,
        category: {
          ...songCategoryColors[song.category],
          icon: disc ?? null,
          label: music(`category.${song.category}`),
        },
        credits: (['lyricist', 'composer', 'arranger'] as const)
          .filter((key) => song.credits[key])
          .map((key) => ({
            label: music(`credits.${key}`),
            value: song.credits[key]!,
          })),
        difficulties: difficulties.map((key) => {
          const data = song.difficulties[key];
          return {
            color: songDifficultyColors[key],
            level: data.level,
            name: key.toUpperCase(),
            notes: formatInteger(data.notes),
            nps: data.stats ? nps(data.stats.averageNps) : null,
          };
        }),
        fontFamily: family,
        icon: icon.src,
        jacket: jacket?.src ?? null,
        length: formatLength(song.length),
        notesLabel: translateShare(site, 'song.notes'),
        reading: song.titleRubyJa ?? null,
        singers: {
          avatars: singers.slice(0, 5).map((member, index) => ({
            color: member?.color1 ? `#${member.color1}` : null,
            src: avatars[index]?.src ?? null,
          })),
          // One member: their name as the site shows it; else the game's
          // credited singer line ("hololive English -Myth-").
          name:
            singers.length === 1 && singers[0]
              ? singers[0].name
              : (song.singer ??
                singers
                  .map((member) => member?.name)
                  .filter(Boolean)
                  .join(translateShare(site, 'list.separator'))),
        },
        title: song.title,
      });
    }

    if (image.kind === 'card') {
      const { skills, ...detail } = await api<
        CardDetail & { skills: SkillTables }
      >(`/cards/${encodeURIComponent(image.id)}`).catch((error: unknown) => {
        if ((error as { statusCode?: number }).statusCode === 404) notFound();
        throw error;
      });
      const card = detail.card;
      const grown = cardShareGrowth(detail.growth, image.pick);
      if (!grown) throw new OgError(400);
      // A download takes the viewer's theme; the page's own image the card
      // member's light theme (rules-sharecolours).
      const theme = image.theme ?? {
        member: card.characterId,
        mode: 'light' as const,
      };
      const [palette, logo] = await Promise.all([
        themePalette(theme, image.game),
        themeIcon(theme.member, image.game, scale),
      ]);
      const dark = palette.mode === 'dark';
      const types = skillEffectTypes(card, skills);
      const icons = await gameIcons(scale, palette.mode);
      const tile = { height: 46, width: 46 };
      const levelOf = {
        active: grown.skillLevels.activeSkill,
        passive: grown.skillLevels.passiveSkill,
        special: grown.skillLevels.specialSkill,
      };
      const runs = (text: string): OgTextRun[] =>
        skillTextSegments(text).map((segment) =>
          segment.attribute
            ? {
                attribute: icons.attribute[segment.attribute] ?? null,
                ...(dark
                  ? { color: palette[`attr-${segment.attribute}`] }
                  : {}),
                text: segment.text,
              }
            : { text: segment.text },
        );
      const skillRow = async (
        key: 'active' | 'passive' | 'special',
      ): Promise<CardOgRow | null> => {
        const rows = detail.skillText[key].filter((row) => row.text);
        const row =
          rows.find((entry) => entry.level === levelOf[key]) ?? rows.at(-1);
        if (!row) return null;
        const art = {
          active: ['skillActiveBase', 'skillActiveLabel', 50 / 52],
          passive: ['skillPassiveBase', 'skillPassiveLabel', 45 / 52],
          special: ['skillSpecialBase', 'skillSpecialLabel', 70 / 53],
        } as const;
        const [baseKey, labelKey, aspect] = art[key];
        const effectType = types[key][row.level];
        const [base, effect, label] = await Promise.all([
          picture(detail.artwork?.[baseKey], false, tile),
          picture(
            effectType === undefined
              ? null
              : detail.skillIcons?.[key === 'passive' ? 'passive' : 'active'][
                  effectType
                ],
            false,
            { height: 38, width: 38 },
          ),
          picture(detail.artwork?.[labelKey], false, { height: 20, width: 26 }),
        ]);
        return {
          icon: {
            aspect,
            base: base?.src ?? null,
            effect: effect?.src ?? null,
            kind: 'skill',
            label: label?.src ?? null,
          },
          level: `Lv.${row.level}`,
          text: runs(row.text),
          title: translateCardDetail(site, `skill.${key}`),
        };
      };
      const costume = card.costumeId ? detail.costumes[card.costumeId] : null;
      const connectRows = card.skillTreeConnectEffectId
        ? (detail.connectEffects[card.skillTreeConnectEffectId] ?? [])
        : [];
      const connect =
        connectRows.find(
          (row) => row.level === grown.skillLevels.connectEffect,
        ) ?? connectRows[0];
      const [art, costumeThumb, ...skillRows] = await Promise.all([
        picture(card.images?.full, true, { height: 369, width: 656 }),
        // Cut out: the tile behind it shows.
        picture(costume?.images?.thumbnail, false, tile),
        skillRow('special'),
        skillRow('active'),
        skillRow('passive'),
      ]);
      const rows: CardOgRow[] = [];
      if (detail.skillText.leader)
        rows.push({
          icon: { kind: 'costume', src: costumeThumb?.src ?? null },
          level: null,
          text: [
            ...(costume?.name ? [{ text: `「${costume.name}」` }] : []),
            ...runs(detail.skillText.leader),
          ],
          title: translateCardDetail(site, 'leader.title'),
        });
      for (const row of skillRows) if (row) rows.push(row);
      if (connect?.description) {
        const grid = buildConnectGraphGrid(
          detail.connectExtents[connect.extentGroupId] ?? [],
        );
        rows.push({
          icon: {
            kind: 'connect',
            src: connectGridSvg(grid.cells, grid.size, palette),
          },
          level: `Lv.${connect.level}`,
          text: runs(connect.description),
          title: translateCardDetail(site, 'connect.title'),
        });
      }
      const statKeys = ['performance', 'technique', 'sense'] as const;
      return cardOg({
        art: art?.src ?? null,
        attribute: {
          icon: icons.attributeByType[card.attributeType] ?? null,
          name: translate(site, `attr.${card.attributeType}` as MessageKey),
        },
        fontFamily: family,
        icon: logo,
        member: card.characterName,
        name: card.name,
        obtain: cardShareObtain(site, detail.obtain?.gachas ?? []),
        palette,
        rows,
        specs: card.specializations.map((stat) => ({
          color: specColors[stat],
          icon: icons.statWhite[stat] ?? null,
          label: translateCardDetail(site, 'spec.label', {
            stat: translate(site, `stat.${stat}`),
          }),
        })),
        star: icons.star,
        stars: card.rarity,
        stats: statKeys.map((key) => ({
          icon: icons.stat[key] ?? null,
          label: translate(site, `stat.${key}`),
          value: shareNumber(grown.stats[key]),
        })),
        total: {
          label: translateShare(site, 'card.total', {
            bloom: grown.bloom,
            level: grown.level,
          }),
          value: shareNumber(grown.total),
        },
      });
    }

    if (image.kind === 'member') {
      const [roster, list] = await Promise.all([
        api<MembersResponse>('/members'),
        api<{ cards: CardItem[] }>('/cards', { fields: 'cards' }),
      ]);
      const member = roster.members.find((entry) => entry.id === image.id);
      if (!member || member.isPlayable === false) return notFound();
      const cards = list.cards.filter((card) => card.characterId === member.id);
      // The 4★ card everyone starts with shows the member best.
      const common =
        cards.find((card) => card.id.includes('-4-cmmn-')) ??
        cards.find((card) => card.rarity === 4);
      const group = roster.groups
        .filter((entry) => entry.characterIds.includes(member.id))
        .sort((a, b) => a.order - b.order)[0];
      const [thumb, motif, palette, logo] = await Promise.all([
        picture(common?.images?.thumbnail ?? member.images?.icon, true, {
          height: 224,
          width: 224,
        }),
        picture(member.images?.motif, false, { height: 360, width: 360 }),
        // The member's own light theme (P1OgMember 2).
        themePalette({ member: member.id, mode: 'light' }, image.game),
        themeIcon(member.id, image.game, scale),
      ]);
      return memberOg({
        fontFamily: family,
        icon: logo,
        lead: [
          ...(group ? [group.name] : []),
          translateShare(site, 'member.cards', { n: cards.length }),
        ].join(translateShare(site, 'separator')),
        motif: motif?.src ?? null,
        name: member.name,
        palette,
        picture: thumb?.src ?? null,
      });
    }

    if (image.kind === 'members') {
      const roster = await api<MembersResponse>('/members');
      const byId = new Map(roster.members.map((member) => [member.id, member]));
      // The playable members in group order, each once, and the groups that
      // have any (as the member list shows them).
      const seen = new Set<string>();
      let groups = 0;
      const members: typeof roster.members = [];
      for (const group of [...roster.groups].sort(
        (a, b) => a.order - b.order,
      )) {
        const playable = group.characterIds
          .map((id) => byId.get(id))
          .filter((member) => member !== undefined)
          .filter((member) => member.isPlayable !== false)
          .sort((a, b) => a.order - b.order);
        if (playable.length > 0) groups++;
        for (const member of playable) {
          if (seen.has(member.id)) continue;
          seen.add(member.id);
          members.push(member);
        }
      }
      const pictures = await Promise.all(
        members.map((member) =>
          picture(member.images?.icon, true, { height: 84, width: 84 }),
        ),
      );
      return membersOg({
        fontFamily: family,
        lead: translateShare(site, 'members.total', {
          groups,
          members: members.length,
        }),
        members: members.map((member, index) => ({
          color: member.color1 ?? null,
          picture: pictures[index]?.src ?? null,
        })),
        title: translate(site, 'nav.members'),
      });
    }

    if (image.kind !== 'compare') return notFound();
    const list = await api<{ cards: CardItem[] }>('/cards', {
      fields: 'cards',
    });
    const byId = new Map(list.cards.map((card) => [card.id, card]));
    const pictures = await Promise.all(
      image.ids.map(async (id) => {
        const card = byId.get(id);
        if (!card) return null;
        const thumb = await picture(card.images?.thumbnail, true, {
          height: 150,
          width: 244,
        });
        return thumb?.src ?? null;
      }),
    );
    return compareOg({
      fontFamily: family,
      icon: icon.src,
      pictures,
      title: translateShare(site, 'compare.title', { n: image.total }),
      total: image.total,
    });
  }

  return { build };
}

/**
 * Han characters take the shapes of the game text's language: Japanese for
 * the Japanese game, Traditional or Simplified Chinese for the Chinese ones,
 * else the site's. The other fonts follow for what the first one lacks, such
 * as Hangul.
 */
export function ogFontFamily(
  site: SiteLocale,
  game: GameLocale | null,
): string {
  const first: keyof typeof ogFontFamilies =
    game === 'jpn' || (game !== 'cht' && game !== 'chs' && site === 'ja')
      ? 'ja'
      : game === 'chs'
        ? 'zh-Hans'
        : 'zh-Hant';
  const families = [
    ogFontFamilies[first],
    ...Object.values(ogFontFamilies).filter(
      (family) => family !== ogFontFamilies[first],
    ),
    'Noto Sans',
  ];
  return families.join(', ');
}

function notFound(): never {
  throw new OgError(404);
}
