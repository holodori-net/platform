import type { MemberPicturesPayload } from '@holodori/game-data/model/member-pages';

import type { Projected } from './api-types.ts';
import type { SiteLocale } from './locales.ts';
import type { ViewerPicture } from './picture-viewer.ts';

import { type MemberMessageKey, translateMember } from './member-messages.ts';

/** How a picture sits in its tile and how large the viewer draws it. */
export type PictureShape =
  | 'art'
  | 'face'
  | 'item'
  | 'package'
  | 'square'
  | 'tap'
  | 'title-large'
  | 'title-medium'
  | 'title-small'
  | 'wide'
  | 'word';

/** One picture of the member's 圖片 page. */
export interface GalleryPicture {
  /** The card that comes with it: the tile leads there. */
  cardId?: string;
  /** The words under the tile are the game's, in its language. */
  gameText?: boolean;
  image: string;
  /** Drawn on the picture: what a package holds. */
  item?: { image: string; thumbnail: null | string };
  key: string;
  /** What it is called, in the viewer and for screen readers. */
  name: string;
  shape: PictureShape;
  /** What it is or how it is obtained: a line under it in the viewer. */
  source: string;
  thumbnail: null | string;
  /** The words under the tile; none leaves the tile without. */
  tile: null | string;
}

/** The originals' usual size, and proportions the files are not stored in. */
const originals: Partial<
  Record<PictureShape, Pick<ViewerPicture, 'ratio' | 'size'>>
> = {
  face: { size: [512, 614] },
  package: { ratio: 11 / 15, size: [512, 698] },
  square: { size: [512, 512] },
  tap: { size: [256, 256] },
  'title-large': { size: [1024, 316] },
  'title-medium': { size: [1024, 482] },
  'title-small': { size: [512, 512] },
  wide: { size: [2048, 1152] },
  word: { size: [1024, 512] },
};

/**
 * What the viewer shows for a picture: always the originals, with the small
 * copies of the tiles only to stand in until they are there.
 * @param picture - The picture.
 * @param url - Makes an address of a stored path.
 * @param gameLang - The language of the game's words.
 */
export function viewerPicture(
  picture: GalleryPicture,
  url: (path: null | string) => null | string,
  gameLang?: string,
): ViewerPicture {
  const { image, item, key, name, shape, source, thumbnail } = picture;
  return {
    ...originals[shape],
    cutout: shape !== 'wide' && shape !== 'tap',
    image: url(image),
    item: item && {
      image: url(item.image),
      preview: url(item.thumbnail ?? item.image),
    },
    key,
    lang: picture.gameText ? gameLang : undefined,
    name,
    preview: url(thumbnail ?? image),
    source,
  };
}

export interface GalleryGroup {
  key: string;
  note?: string;
  pictures: GalleryPicture[];
  /** Columns of the section's grid it takes up on wide screens. */
  span: number;
  title: string;
}

export interface GallerySection {
  /** Counted beside the title; the parts of one whole are not. */
  counted: boolean;
  groups: GalleryGroup[];
  id:
    | 'birthday'
    | 'faces'
    | 'full'
    | 'goods'
    | 'icons'
    | 'live-skin'
    | 'outfits'
    | 'stickers'
    | 'titles';
  title: string;
}

type Pictures = Projected<MemberPicturesPayload>;
type Titles = Pictures['titles'];

/** The titles' groups on the page, with the game's groups each holds. */
const titleGroups = [
  {
    key: 'goal',
    note: 'titles.goalNote',
    of: ['unlock', 'rank'],
    span: 7,
    title: 'titles.goal',
  },
  {
    key: 'membership',
    note: 'titles.membershipNote',
    of: ['join', 'medal'],
    span: 7,
    title: 'titles.membership',
  },
  {
    key: 'rating',
    note: 'titles.ratingNote',
    of: ['rating'],
    span: 8,
    title: 'titles.rating',
  },
  {
    key: 'score',
    note: 'titles.scoreNote',
    of: ['score'],
    span: 6,
    title: 'titles.score',
  },
] as const satisfies readonly {
  key: string;
  note: MemberMessageKey;
  of: readonly Titles[number]['group'][];
  span: number;
  title: MemberMessageKey;
}[];

/**
 * The sections of the 圖片 page in the order it shows them, each a run of
 * pictures the viewer steps through. A section without pictures is left out.
 * @param pictures - The payload in one game language.
 * @param member - The member's name in that language.
 * @param site - The language of the page's own words.
 */
export function gallerySections(
  pictures: Pictures,
  member: string,
  site: SiteLocale,
): GallerySection[] {
  const m = (key: MemberMessageKey, params?: Record<string, number | string>) =>
    translateMember(site, key, params);
  const one = (
    list: GalleryPicture[],
    extra: Partial<GalleryGroup> = {},
  ): GalleryGroup => ({
    key: 'all',
    pictures: list,
    span: 8,
    title: '',
    ...extra,
  });
  const picture = (
    from: { image: string; thumbnail: null | string },
    rest: Omit<GalleryPicture, 'image' | 'thumbnail'>,
  ): GalleryPicture => ({
    ...rest,
    image: from.image,
    thumbnail: from.thumbnail,
  });

  const full: GalleryPicture[] = [];
  if (pictures.art)
    full.push(
      picture(pictures.art, {
        key: 'art',
        name: m('pictures.full.art'),
        shape: 'art',
        source: m('pictures.full.artSource'),
        tile: null,
      }),
    );
  if (pictures.room)
    full.push(
      picture(pictures.room, {
        key: 'room',
        name: m('pictures.full.room'),
        shape: 'wide',
        source: m('pictures.full.roomSource', { member }),
        tile: null,
      }),
    );

  const outfit = (
    entry: Pictures['outfits']['park'][number],
    source: MemberMessageKey,
  ) =>
    picture(entry, {
      gameText: true,
      key: entry.id,
      name: entry.name,
      shape: 'square',
      source: m(source),
      tile: entry.name,
    });
  const live = pictures.outfits.live.map((entry) => ({
    ...outfit(entry, 'pictures.outfits.live'),
    cardId: entry.card?.id,
  }));

  const sticker = (
    entry: Pictures['stickers']['join'][number],
    source: string,
  ) =>
    picture(entry, {
      gameText: true,
      key: entry.id,
      name: entry.name,
      shape: 'item',
      source,
      tile: null,
    });
  const tradeNote = m('pictures.stickers.tradeNote', {
    medal: pictures.stickers.medal ?? m('icon.medal'),
  });

  const titleTexts = (title: Titles[number]) => {
    const n = title.value ?? 0;
    switch (title.group) {
      case 'join':
        return [m('titles.join'), m('titles.joinSource')] as const;
      case 'medal':
        // The page is the member's: their name in front says nothing new.
        return [
          title.name.replace(member, '').trim(),
          m('titles.medalSource'),
        ] as const;
      case 'rank':
        return [
          m('titles.rank', { n }),
          m('titles.rankSource', { n }),
        ] as const;
      case 'rating':
        return [
          m('titles.top', { n }),
          m('titles.ratingSource', { n }),
        ] as const;
      case 'score':
        return [String(n), m('titles.scoreSource', { n })] as const;
      case 'unlock':
        return [m('titles.unlock'), m('titles.unlock')] as const;
    }
  };

  // Years tell the birthdays apart once there is more than one.
  const years = pictures.birthdays.length > 1;
  const birthdays = pictures.birthdays.flatMap(
    ({ banner, date, login, title }) => {
      const named = (key: MemberMessageKey) =>
        years ? `${m(key)} ${date.slice(0, 4)}` : m(key);
      const wide = (
        entry: { image: string; thumbnail: null | string } | null,
        key: MemberMessageKey,
      ) =>
        entry
          ? [
              picture(entry, {
                key: `${key}-${date}`,
                name: named(key),
                shape: 'wide',
                source: member,
                tile: named(key),
              }),
            ]
          : [];
      return [
        ...wide(banner, 'pictures.birthday.banner'),
        ...wide(login, 'pictures.birthday.login'),
        ...(title
          ? [
              picture(title, {
                gameText: true,
                key: `${title.id}-${date}`,
                name: title.name,
                shape: 'title-medium' as const,
                source: named('pictures.birthday.title'),
                tile: named('pictures.birthday.title'),
              }),
            ]
          : []),
      ];
    },
  );

  const skin: GalleryPicture[] = [];
  const { combo, preview, tap, words } = pictures.liveSkin;
  const skinSource = m('pictures.liveSkin');
  if (preview)
    skin.push(
      picture(preview, {
        key: 'preview',
        name: m('live.preview'),
        shape: 'wide',
        source: skinSource,
        tile: null,
      }),
    );
  for (const entry of words)
    skin.push(
      picture(entry, {
        key: entry.word,
        name: entry.word.toUpperCase(),
        shape: 'word',
        source: skinSource,
        tile: null,
      }),
    );
  if (combo)
    skin.push(
      picture(combo, {
        key: 'combo',
        name: m('live.combo'),
        shape: 'word',
        source: skinSource,
        tile: null,
      }),
    );
  if (tap)
    skin.push(
      picture(tap, {
        key: 'tap',
        name: m('live.tap'),
        shape: 'tap',
        source: skinSource,
        tile: null,
      }),
    );

  const sections: GallerySection[] = [
    {
      counted: false,
      groups: [one(full)],
      id: 'full',
      title: m('pictures.full'),
    },
    {
      counted: true,
      groups: [
        one(live, {
          key: 'live',
          note: m('pictures.outfits.liveNote'),
          title: m('pictures.outfits.live'),
        }),
        one(
          pictures.outfits.park.map((entry) =>
            outfit(entry, 'pictures.outfits.park'),
          ),
          { key: 'park', title: m('pictures.outfits.park') },
        ),
      ],
      id: 'outfits',
      title: m('pictures.outfits'),
    },
    {
      counted: true,
      groups: [
        one(
          pictures.goods.map((entry) => ({
            ...picture(entry, {
              gameText: true,
              key: entry.id,
              name: entry.name,
              shape: 'package',
              source: m('pictures.goods'),
              tile: entry.name,
            }),
            item: entry.item ?? undefined,
          })),
        ),
      ],
      id: 'goods',
      title: m('pictures.goods'),
    },
    {
      counted: true,
      groups: [
        one(
          pictures.stickers.join.map((entry) =>
            sticker(entry, m('pictures.stickers.joinNote')),
          ),
          {
            key: 'join',
            note: m('pictures.stickers.joinNote'),
            span: 2,
            title: m('pictures.stickers.join'),
          },
        ),
        one(
          pictures.stickers.trade.map((entry) => sticker(entry, tradeNote)),
          {
            key: 'trade',
            note: tradeNote,
            span: 6,
            title: m('pictures.stickers.trade'),
          },
        ),
      ],
      id: 'stickers',
      title: m('pictures.stickers'),
    },
    {
      counted: true,
      groups: titleGroups.map((group) => ({
        key: group.key,
        note: m(group.note),
        pictures: pictures.titles
          .filter((title) =>
            (group.of as readonly string[]).includes(title.group),
          )
          .map((title) => {
            const [tile, source] = titleTexts(title);
            return picture(title, {
              gameText: title.group === 'medal',
              key: title.id,
              name: title.name,
              shape: `title-${title.size}` as const,
              source,
              tile,
            });
          }),
        span: group.span,
        title: m(group.title),
      })),
      id: 'titles',
      title: m('pictures.titles'),
    },
    {
      counted: true,
      groups: [one(birthdays)],
      id: 'birthday',
      title: m('pictures.birthday'),
    },
    {
      counted: true,
      groups: [
        one(
          pictures.faces.map((entry) => {
            const name = `${m(`face.${entry.expression}`)} ${entry.number}`;
            return picture(entry, {
              key: name,
              name,
              shape: 'face',
              source: m('face.source', { member }),
              tile: name,
            });
          }),
        ),
      ],
      id: 'faces',
      title: m('pictures.faces'),
    },
    {
      counted: false,
      groups: [one(skin)],
      id: 'live-skin',
      title: m('pictures.liveSkin'),
    },
    {
      counted: true,
      groups: [
        one(
          pictures.icons.map((entry) => {
            const name = m(`icon.${entry.kind}`);
            return picture(entry, {
              key: entry.kind,
              name,
              shape: 'item',
              source: member,
              tile: name,
            });
          }),
        ),
      ],
      id: 'icons',
      title: m('pictures.icons'),
    },
  ];
  return sections
    .map((section) => ({
      ...section,
      groups: section.groups.filter((group) => group.pictures.length),
    }))
    .filter((section) => section.groups.length);
}
