import {
  and,
  asc,
  eq,
  isNotNull,
  isNull,
  like,
  notLike,
  or,
} from 'drizzle-orm';

import type { CardListItemData } from '../model/cards/list-data.ts';
import type { CharacterData } from '../model/characters.ts';
import type { MusicListItem } from '../model/music.ts';
import type { GameDatabase } from './database.ts';

import { type AssetResolver, memberImages } from '../model/assets.ts';
import {
  localizedPicture,
  memberPictures,
  picture,
} from '../model/member-assets.ts';
import {
  type MemberExchange,
  type MemberExchangePartner,
  type MemberPicturesPayload,
  type MemberProfilePayload,
  type MemberTitle,
  type MemberTitleGroup,
  memberTitleGroups,
  memberTitleSizes,
  memberVoiceCategories,
  type MemberVoiceLine,
  type MemberVoicesPayload,
} from '../model/member-pages.ts';
import { lineName, OBTAINED } from './card-voices.ts';
import { parseJsonArray } from './common/json-array.ts';
import { readTexts } from './common/texts.ts';
import {
  characterVoice,
  langCharacterVoice,
} from './schema/character-voices.ts';
import { costume, langCostume } from './schema/live-skills.ts';
import {
  emblem,
  item,
  langEmblem,
  langItem,
  langParkAccessory,
  langSdCostume,
  langSdCostumeHairAccessory,
  langStamp,
  liveDialogueVoice,
  membership,
  missionProgress,
  parkAccessory,
  sdCostume,
  sdCostumeHairAccessory,
  stamp,
} from './schema/member-pages.ts';

export interface MemberPages {
  pictures: MemberPicturesPayload;
  profile: MemberProfilePayload;
  voices: MemberVoicesPayload;
}

export interface MemberPagesInput {
  /** Every card of the version, removed ones included. */
  cards: CardListItemData[];
  characters: CharacterData[];
  resolve: AssetResolver;
  songs: MusicListItem[];
}

/** A link of the game without its tracking and subscribe parameters. */
export function plainLink(value: null | string): null | string {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:') return null;
  return `${url.origin}${url.pathname}`;
}

function groupBy<T>(rows: T[], key: (row: T) => null | string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    if (id === null) continue;
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return (id: string) => groups.get(id) ?? [];
}

/** The lines and exchanges of every member, from the game's voice tables. */
function readVoices(
  database: GameDatabase,
  { cards, characters, resolve }: MemberPagesInput,
) {
  const text = readTexts(database, langCharacterVoice);
  const spoken = (langId: null | string) => {
    const value = text(langId);
    return { text: value, textJa: value.jpn };
  };
  const audio = (voiceAssetId: null | string) =>
    voiceAssetId === null ? null : resolve('member-voice', voiceAssetId);

  const lines = groupBy(
    database
      .select()
      .from(characterVoice)
      .where(
        and(
          isNotNull(characterVoice.characterVoiceCategoryId),
          // The lines a card brings are on the card's page.
          or(
            isNull(characterVoice.viewConditionGroupId),
            notLike(characterVoice.viewConditionGroupId, `${OBTAINED}card-%`),
          ),
        ),
      )
      .orderBy(asc(characterVoice.order), asc(characterVoice.id))
      .all(),
    (row) => row.characterId,
  );
  const category = (id: null | string) =>
    memberVoiceCategories.find(
      (name) => id === `character_voice_category-${name}`,
    );
  const voicesOf = (id: string): MemberVoiceLine[] =>
    lines(id)
      .flatMap((row) => {
        const found = category(row.characterVoiceCategoryId);
        if (!found) return [];
        const name = text(row.nameLangId);
        return {
          audio: audio(row.voiceAssetId),
          category: found,
          id: row.id,
          name: Object.fromEntries(
            Object.entries(name).map(([locale, value]) => [
              locale,
              lineName(value),
            ]),
          ) as typeof name,
          ...spoken(row.textLangId),
        };
      })
      .sort(
        (a, b) =>
          memberVoiceCategories.indexOf(a.category) -
          memberVoiceCategories.indexOf(b.category),
      );

  const playable = new Map(
    characters
      .filter((character) => character.isPlayable)
      .map((character) => [character.id, character]),
  );
  const cardNames = new Map(cards.map((card) => [card.id, card.name]));
  const said = new Map(
    database
      .select()
      .from(characterVoice)
      .all()
      .map((row) => [row.id, row]),
  );
  /** The exchanges by member, then by partner. */
  const exchanges = new Map<string, Map<string, MemberExchange[]>>();
  const record = (from: string, to: string, exchange: MemberExchange) => {
    const partners = exchanges.get(from) ?? new Map<string, MemberExchange[]>();
    exchanges.set(from, partners);
    partners.set(to, [...(partners.get(to) ?? []), exchange]);
  };
  for (const row of database
    .select()
    .from(liveDialogueVoice)
    .orderBy(asc(liveDialogueVoice.order), asc(liveDialogueVoice.id))
    .all()) {
    const voices = parseJsonArray(row.characterVoiceIds, {
      field: 'character_voice_ids',
      rowId: row.id,
      table: 'LiveDialogueVoice',
    }).flatMap((id) => said.get(id) ?? []);
    const [first, second] = voices.map((voice) => voice.characterId);
    // A line said alone is no exchange.
    if (
      voices.length !== 2 ||
      !first ||
      !second ||
      first === second ||
      !playable.has(first) ||
      !playable.has(second)
    )
      continue;
    const condition = voices[0]!.viewConditionGroupId ?? '';
    const cardId = condition.startsWith(`${OBTAINED}card-`)
      ? condition.slice(OBTAINED.length)
      : null;
    const cardName = cardId === null ? undefined : cardNames.get(cardId);
    const exchange: MemberExchange = {
      card: cardId !== null && cardName ? { id: cardId, name: cardName } : null,
      id: row.id,
      lines: voices.map((voice) => ({
        audio: audio(voice.voiceAssetId),
        characterId: voice.characterId!,
        ...spoken(voice.textLangId),
      })),
    };
    record(first, second, exchange);
    record(second, first, exchange);
  }
  const exchangesOf = (id: string): MemberExchangePartner[] =>
    [...playable.values()].flatMap((partner) => {
      const found = exchanges.get(id)?.get(partner.id);
      if (!found) return [];
      return {
        // Those every pair has come before those a card brings.
        exchanges: [
          ...found.filter((exchange) => exchange.card === null),
          ...found.filter((exchange) => exchange.card !== null),
        ],
        icon: memberImages(resolve, partner.assetId).icon,
        id: partner.id,
        name: partner.name,
      };
    });

  return (character: CharacterData): MemberVoicesPayload => ({
    exchanges: exchangesOf(character.id),
    music:
      character.bgmAssetId === null
        ? null
        : resolve('member-bgm', character.bgmAssetId, 'aac'),
    voices: voicesOf(character.id),
  });
}

/** What the asset ids of titles call each way to earn one. */
const titleKinds: Readonly<Record<string, MemberTitleGroup>> = {
  'best-score-rating': 'score',
  'character-get': 'unlock',
  'character-level': 'rank',
  'highest-score-rating': 'rating',
  membership: 'medal',
  'membership-join': 'join',
};
const titleVariants = {
  large: 'thumb-720',
  medium: 'thumb-544',
  small: 'thumb-256',
} as const;

/** `{s|m|l}_chr-{kind}-{member}[-{number}]` */
const titleAsset = /^([sml])_chr-([a-z-]+)-(\d{5})(?:-(\d+))?$/;
const birthdayAsset = /^m_(birthday-chr-(\d{5})-(\d{2})(\d{2})(\d{2}))$/;

function readPictures(
  database: GameDatabase,
  { cards, resolve }: MemberPagesInput,
) {
  const costumeName = readTexts(database, langCostume);
  const sdCostumeName = readTexts(database, langSdCostume);
  const accessoryName = readTexts(database, langParkAccessory);
  const headwearName = readTexts(database, langSdCostumeHairAccessory);
  const stampName = readTexts(database, langStamp);
  const emblemName = readTexts(database, langEmblem);
  const itemName = readTexts(database, langItem);

  const costumes = groupBy(
    database
      .select()
      .from(costume)
      .orderBy(asc(costume.order), asc(costume.id))
      .all(),
    (row) => row.characterId,
  );
  const sdCostumes = groupBy(
    database
      .select()
      .from(sdCostume)
      .orderBy(asc(sdCostume.order), asc(sdCostume.id))
      .all(),
    (row) => row.characterId,
  );
  const accessories = groupBy(
    database
      .select()
      .from(parkAccessory)
      .orderBy(asc(parkAccessory.order), asc(parkAccessory.id))
      .all(),
    (row) => row.characterId,
  );
  const headwear = groupBy(
    database
      .select()
      .from(sdCostumeHairAccessory)
      .orderBy(
        asc(sdCostumeHairAccessory.order),
        asc(sdCostumeHairAccessory.id),
      )
      .all(),
    (row) => row.characterId,
  );
  const stamps = database
    .select()
    .from(stamp)
    .orderBy(asc(stamp.order), asc(stamp.id))
    .all();
  const emblems = database
    .select()
    .from(emblem)
    .orderBy(asc(emblem.order), asc(emblem.id))
    .all();
  const memberships = database
    .select()
    .from(membership)
    .all()
    .map((row) => {
      const context = {
        rowId: row.shopChargeItemSubscriptionShopChargeItemId,
        table: 'Membership',
      };
      const medal =
        row.characterCoinItemId === null
          ? undefined
          : database
              .select({ nameLangId: item.nameLangId })
              .from(item)
              .where(eq(item.id, row.characterCoinItemId))
              .get();
      return {
        assetId: row.thumbnailAssetId,
        characterIds: parseJsonArray(row.characterIds, {
          ...context,
          field: 'character_ids',
        }),
        joinStampIds: new Set(
          parseJsonArray(row.stampIds, { ...context, field: 'stamp_ids' }),
        ),
        medal: medal?.nameLangId ? itemName(medal.nameLangId) : null,
      };
    });
  /** The mission value that gives each title. */
  const thresholds = new Map(
    database
      .select()
      .from(missionProgress)
      .where(like(missionProgress.rewards, '%"emblem-chr-%'))
      .all()
      .flatMap((row) =>
        parseJsonArray<{ resource_id?: string }>(row.rewards, {
          field: 'rewards',
          rowId: row.missionId,
          table: 'MissionProgress',
        }).flatMap(({ resource_id }) =>
          resource_id?.startsWith('emblem-chr-')
            ? [[resource_id, Number(row.threshold)] as const]
            : [],
        ),
      ),
  );
  /** A costume and its card carry the same asset key; the card's adds its rarity. */
  const cardByCostume = new Map(
    cards.flatMap((card) =>
      card.assetId === null
        ? []
        : [[card.assetId.replace(/^(\d+)-\d+-/, '$1-'), card] as const],
    ),
  );

  return (character: CharacterData, assetId: string): MemberPicturesPayload => {
    const shared = memberships.find((entry) =>
      entry.characterIds.includes(character.id),
    );
    const sharedId = shared?.assetId ?? assetId;

    const titles = emblems.flatMap((row): MemberTitle[] => {
      const [, size, kind, member, number] = titleAsset.exec(row.assetId) ?? [];
      const group = kind && titleKinds[kind];
      if (!group || !size) return [];
      if (
        member !== (group === 'join' || group === 'medal' ? sharedId : assetId)
      )
        return [];
      const name = { l: 'large', m: 'medium', s: 'small' }[
        size
      ] as (typeof memberTitleSizes)[number];
      const drawn = localizedPicture(
        resolve,
        `member-emblem-${name}`,
        row.assetId,
        titleVariants[name],
      );
      if (!drawn) return [];
      return [
        {
          ...drawn,
          group,
          id: row.id,
          name: emblemName(row.nameLangId),
          size: name,
          value:
            group === 'unlock' || group === 'join'
              ? null
              : group === 'medal' || group === 'rating'
                ? Number(number)
                : (thresholds.get(row.id) ?? null),
        },
      ];
    });

    const birthdays = emblems
      .flatMap((row) => {
        const [, key, member, year, month, day] =
          birthdayAsset.exec(row.assetId) ?? [];
        if (!key || member !== assetId) return [];
        const drawn = localizedPicture(
          resolve,
          'member-emblem-medium',
          row.assetId,
          titleVariants.medium,
        );
        const wide = (kind: string) =>
          localizedPicture(
            resolve,
            'member-birthday',
            `${kind}_${key}`,
            'thumb-640',
          );
        return {
          banner: wide('banner_full'),
          date: `20${year}-${month}-${day}`,
          login: wide('login_bg'),
          title: drawn && {
            ...drawn,
            id: row.id,
            name: emblemName(row.nameLangId),
          },
        };
      })
      .filter((entry) => entry.banner ?? entry.login ?? entry.title)
      .sort((a, b) => b.date.localeCompare(a.date));

    const stickers = (own: (id: string) => boolean) =>
      stamps.flatMap((row) => {
        if (!own(row.id)) return [];
        const drawn = localizedPicture(
          resolve,
          'member-sticker',
          row.assetId,
          'thumb-256',
        );
        return drawn
          ? { ...drawn, id: row.id, name: stampName(row.nameLangId) }
          : [];
      });

    const goods = [
      ...accessories(character.id).flatMap((row) => {
        const drawn =
          row.parkCharacterShopThumbnailAssetId !== null &&
          picture(
            resolve,
            'member-goods',
            `acc_shop_${row.parkCharacterShopThumbnailAssetId}`,
            'thumb-292',
          );
        return drawn
          ? {
              ...drawn,
              id: row.id,
              item: null,
              name: accessoryName(row.nameLangId),
            }
          : [];
      }),
      ...headwear(character.id)
        .flatMap((row) => {
          const own = picture(
            resolve,
            'member-goods',
            `hair_shop_${row.thumbnailAssetId}`,
            'thumb-292',
          );
          const drawn =
            own ??
            picture(resolve, 'park-headwear-pack', row.assetId, 'thumb-308');
          return drawn
            ? {
                ...drawn,
                id: row.id,
                item: own
                  ? null
                  : picture(resolve, 'park-headwear', row.assetId, 'thumb-256'),
                name: headwearName(row.nameLangId),
              }
            : [];
        })
        // The member's own design first.
        .sort((a, b) => Number(a.item !== null) - Number(b.item !== null)),
    ];

    return {
      ...memberPictures(resolve, assetId, sharedId),
      birthdays,
      goods,
      outfits: {
        live: costumes(character.id).flatMap((row) => {
          const drawn = picture(resolve, 'live-outfit', row.assetId);
          const card = cardByCostume.get(row.assetId);
          return drawn
            ? {
                ...drawn,
                card: card ? { id: card.id, name: card.name } : null,
                id: row.id,
                name: costumeName(row.nameLangId),
              }
            : [];
        }),
        park: sdCostumes(character.id).flatMap((row) => {
          const drawn = picture(
            resolve,
            'park-outfit',
            row.id.replace(/^sdcos-/, ''),
            'thumb-256',
          );
          return drawn
            ? { ...drawn, id: row.id, name: sdCostumeName(row.nameLangId) }
            : [];
        }),
      },
      stickers: {
        join: stickers((id) => shared?.joinStampIds.has(id) ?? false),
        medal: shared?.medal ?? null,
        trade: stickers((id) =>
          id.startsWith(`stamp-chr-membership_${sharedId}-`),
        ),
      },
      titles: titles.sort(
        (a, b) =>
          memberTitleGroups.indexOf(a.group) -
          memberTitleGroups.indexOf(b.group),
      ),
    };
  };
}

/** What the page of every playable member shows, by member id. */
export function readMemberPages(
  database: GameDatabase,
  input: MemberPagesInput,
): Map<string, MemberPages> {
  const voices = readVoices(database, input);
  const pictures = readPictures(database, input);
  const cards = groupBy(input.cards, (card) => card.characterId);
  return new Map(
    input.characters.flatMap((character) => {
      if (!character.isPlayable || character.assetId === null) return [];
      const profile: MemberProfilePayload = {
        birthday: character.birthday,
        cards: cards(character.id).length,
        comment: character.comment,
        debut: character.debutDate,
        description: character.description,
        fanName: character.fanName,
        links: {
          x: plainLink(character.xUrl),
          youtube: plainLink(character.youtubeUrl),
        },
        songs: input.songs
          .filter((song) => song.characterIds.includes(character.id))
          .map(({ atLaunch, id, releasedAt }) => ({
            atLaunch,
            id,
            releasedAt,
          })),
      };
      return [
        [
          character.id,
          {
            pictures: pictures(character, character.assetId),
            profile,
            voices: voices(character),
          },
        ] as const,
      ];
    }),
  );
}
