import { z } from 'zod';

import type { ChartPreview } from './charts/preview.ts';
import type { CardDetailPayload } from './model/cards/detail.ts';
import type { CardListPayload } from './model/cards/list-data.ts';
import type { CharacterListItemData } from './model/characters.ts';
import type { GachasPayload } from './model/gachas.ts';
import type { HomePayload } from './model/home.ts';
import type {
  MemberPicturesPayload,
  MemberProfilePayload,
  MemberVoicesPayload,
} from './model/member-pages.ts';
import type { MemberGroup } from './model/member-select.ts';
import type { MusicDetailPayload, MusicListPayload } from './model/music.ts';
import type { SearchIndexPayload } from './search.ts';
import type { MemberTheme } from './theme.ts';

import { gameLocales } from './language.ts';
import { cardArtworkKinds } from './model/assets.ts';
import {
  liveSkinWords,
  memberExpressions,
  memberIconKinds,
  memberTitleGroups,
  memberTitleSizes,
  memberVoiceCategories,
} from './model/member-pages.ts';
import { cardVoiceKinds } from './model/voices.ts';
import {
  type ThemesPayload,
  type ThemeTokenName,
  themeTokenNames,
} from './theme-tokens.ts';

/** A text in every game locale, as the data files store it. */
export const localizedTextSchema = z.record(z.enum(gameLocales), z.string());

const id = z.string();
const nullableId = z.string().nullable();
const int = z.number().int();
const nullableInt = z.number().int().nullable();

/**
 * Schemas of the payload files under `data/{mv}/`, built around `text`, the
 * schema of a localized text. The data files use `localizedTextSchema`; the
 * API, which can project texts to one locale, documents a wider schema.
 *
 * The keys are the names the API reference uses for these schemas.
 */
export function createPayloadSchemas<Text extends z.ZodType>(text: Text) {
  const statKey = z.enum(['performance', 'technique', 'sense']);
  const stats = z.object({
    performance: z.number(),
    sense: z.number(),
    technique: z.number(),
  });

  const descriptionEntity = z.enum([
    'target',
    'character',
    'group',
    'attribute',
    'judgement',
  ]);
  const SkillDescription = z
    .object({
      params: z.record(
        z.string(),
        z.union([
          z.number(),
          z.string(),
          z.object({ id, kind: descriptionEntity }),
        ]),
      ),
      templateId: id,
    })
    .describe(
      'A skill text: the id of a template in `skills.catalog.templates` and the values of its parameters.',
    );
  const gachaTime = z.iso.datetime().nullable();
  const CardObtainGacha = z.object({
    endAt: gachaTime,
    id,
    name: text,
    pickup: z
      .boolean()
      .describe('Whether the card has a raised rate in this gacha.'),
    startAt: gachaTime,
  });
  const describedEntry = z.object({
    description: SkillDescription.nullable(),
    type: int,
  });

  /** Paths under the assets domain, by role. */
  const images = <K extends string>(roles: readonly K[]) =>
    z.object(
      Object.fromEntries(
        roles.map((role) => [role, z.string().nullable()]),
      ) as Record<K, z.ZodNullable<z.ZodString>>,
    );
  const memberImages = images([
    'icon',
    'keyChain',
    'keyRing',
    'keyWiring',
    'motif',
    'motifIcon',
  ]);
  const CardListItem = z.object({
    addedAt: z.iso
      .datetime()
      .nullable()
      .describe(
        'When the data build first saw the card. Null for cards that were already there when tracking began: the game data has no release date.',
      ),
    assetId: nullableId,
    attributeType: int,
    characterAssetId: nullableId,
    characterId: id,
    characterName: text,
    characterOrder: int,
    costumeId: nullableId,
    id,
    images: images(['full', 'thumbnail', 'vertical']).describe(
      'Paths of the card’s images under the assets domain: the full illustration, the same 640 px wide, and the vertical crop. Null where the asset revision has no such image.',
    ),
    level: int.describe('The maximum level the stats are given at.'),
    liveActiveSkillId: id,
    livePassiveSkillId: id,
    liveSpecialSkillId: id,
    name: text,
    order: int,
    rarity: int,
    removedAt: z.iso
      .datetime()
      .nullable()
      .describe(
        'When the data build first found the card gone from the game, else null. A removed card keeps the data of the last version that had it.',
      ),
    skillTreeConnectEffectId: nullableId,
    specializations: z.array(statKey),
    stats,
    total: z.number(),
  });

  const LivePassiveSkillLevel = z.object({
    additionalLivePassiveSkillEffectGroupId: nullableId,
    additionalLiveSkillTriggerGroupId: nullableId,
    level: int,
    livePassiveSkillEffectGroupId: id,
    livePassiveSkillId: id,
    liveSkillTriggerGroupId: nullableId,
  });
  const LiveActiveSkillLevel = z.object({
    activationProbabilityPermilMultiply: nullableInt,
    additionalLiveActiveSkillEffectGroupId: nullableId,
    additionalLiveSkillTriggerGroupId: nullableId,
    coolTimeMillisecond: nullableInt,
    effectDurationMillisecond: nullableInt,
    level: int,
    limitCount: nullableInt,
    liveActiveSkillEffectGroupId: id,
    liveActiveSkillId: id,
    liveSkillTriggerGroupId: nullableId,
  });
  const LiveSpecialSkillLevel = z.object({
    additionalLiveActiveSkillEffectGroupId: nullableId,
    additionalLiveSkillTriggerGroupId: nullableId,
    effectDurationMillisecond: nullableInt,
    level: int,
    liveActiveSkillEffectGroupId: id,
    liveSpecialSkillId: id,
  });
  const LiveLeaderSkill = z.object({
    additionalLivePassiveSkillEffectGroupId: nullableId,
    additionalLiveSkillTriggerGroupId: nullableId,
    id,
    livePassiveSkillEffectGroupId: id,
    liveSkillTriggerGroupId: nullableId,
  });

  const labels = z.record(z.string(), text);
  const CardSkills = z
    .object({
      activeEffects: z
        .record(z.string(), z.array(describedEntry).readonly())
        .readonly(),
      activeSkills: z.record(z.string(), z.array(LiveActiveSkillLevel)),
      catalog: z.object({
        labels: z.object({
          attribute: labels,
          character: labels,
          group: labels,
          judgement: labels,
          probability: labels.exactOptional(),
        }),
        templates: z
          .record(
            z.string(),
            z.object({ parameters: z.array(z.string()), text }),
          )
          .readonly(),
      }),
      effects: z
        .record(z.string(), z.array(describedEntry).readonly())
        .readonly(),
      leaderSkills: z.record(z.string(), LiveLeaderSkill),
      passiveSkills: z.record(z.string(), z.array(LivePassiveSkillLevel)),
      specialSkills: z.record(z.string(), z.array(LiveSpecialSkillLevel)),
      targets: z
        .array(z.object({ description: SkillDescription.nullable(), id }))
        .readonly(),
      triggers: z
        .record(
          z.string(),
          z
            .array(z.object({ description: SkillDescription.nullable() }))
            .readonly(),
        )
        .readonly(),
    })
    .describe(
      'The skills of the cards in the response, keyed by skill id, with the texts that describe them. Removed cards in a card list have no rows here; `skillTexts` covers them.',
    );

  const skillTextLevel = z.object({ level: int, text });
  const CardSkillText = z
    .object({
      active: z.array(skillTextLevel),
      leader: text
        .nullable()
        .describe("The leader skill of the card's costume, when it has one."),
      passive: z.array(skillTextLevel),
      special: z.array(skillTextLevel),
    })
    .describe(
      'The composed skill texts of one card, per skill level. A text keeps the `[attribute=cute|pure|happy]…[/attribute]` markup of the game.',
    );

  const ConnectEffectLevel = z.object({
    description: text,
    extentGroupId: id,
    level: int,
  });
  const position = z.object({ x: z.number(), y: z.number() });
  const connect = {
    connectEffects: z.record(z.string(), z.array(ConnectEffectLevel)),
    connectExtents: z.record(z.string(), z.array(position)),
  };

  const CardList = z.object({
    cards: z.array(CardListItem),
    ...connect,
    costumes: z.record(
      z.string(),
      z.object({ leaderSkillId: nullableId, name: text }),
    ),
    searchTextByCardId: z
      .record(z.string(), z.string())
      .describe(
        'Lower-case text of every locale per card, for searching. Not projected by `game`.',
      ),
    skills: CardSkills,
    skillTexts: z
      .record(z.string(), CardSkillText)
      .describe('Composed skill texts per card id.'),
  });

  const CardDetail = z.object({
    artwork: images(cardArtworkKinds).describe(
      'Paths of the artwork every card page is drawn with (frames, group plates, skill tiles and labels, patterns, the rarity star animation) under the assets domain. The same in every card of a data version; null where the asset revision has no such file.',
    ),
    card: CardListItem.extend({ assetType: int }),
    characterImages: memberImages.describe(
      'Paths of the images of the card’s member under the assets domain.',
    ),
    characterGroups: z.array(
      z.object({ color1: z.string(), color2: z.string(), id, name: text }),
    ),
    ...connect,
    costumes: z.record(
      z.string(),
      z.object({
        assetId: id,
        images: images(['thumbnail']),
        leaderSkillId: nullableId,
        name: text,
      }),
    ),
    growth: z.object({
      levelLimits: z.array(z.object({ levelLimit: int, limitBreakCount: int })),
      levels: z.array(z.object({ level: int, parameterBaseValue: z.number() })),
      potentials: z.array(
        z.object({ effectType: int, upgradeCount: int, value: z.number() }),
      ),
      weightsPermil: stats,
    }),
    obtain: z
      .object({ gachas: z.array(CardObtainGacha) })
      .nullable()
      .describe(
        'How to obtain the card, from the archive of the game’s gacha list: the gachas that feature it (`pickup`) and the permanent gachas whose pool has it. An empty list means no archived gacha gives it (gachas before 2026-09-29 were not archived); null when the data version was built without the archive.',
      ),
    lastSeen: z
      .object({ builtAt: z.iso.datetime(), masterVersion: id })
      .nullable()
      .describe(
        'For a removed card, the last data version that had it; null while the card is in the game.',
      ),
    media: images(['movieFull0', 'movieFull1', 'movieSign', 'voice']).describe(
      'Paths of the card’s movies (WebM: the animated illustration before and after special training, and the signature) and voice line (FLAC) under the assets domain; null where the card has none.',
    ),
    skillIcons: z
      .object({
        active: z.record(z.string(), z.string()),
        passive: z.record(z.string(), z.string()),
      })
      .describe(
        'Paths of the skill effect icons under the assets domain, by effect type, for active (and special) and passive skill effects.',
      ),
    skills: CardSkills,
    skillText: CardSkillText,
    voiceAssetId: nullableId,
    voices: z
      .array(
        z.object({
          audio: nullableId.describe(
            'Path of the audio (FLAC) under the assets domain; null when the asset revision has no such file.',
          ),
          id,
          kind: z
            .enum(cardVoiceKinds)
            .describe(
              'Where it is heard: `detail` on the card’s detail screen, `live` in a live, `bloom` once the card has bloomed.',
            ),
          name: text.describe('What the game calls the line.'),
          text: text.describe('What is said, in the game’s translation.'),
          textJa: z
            .string()
            .describe('The Japanese original, whatever `game` is.'),
        }),
      )
      .describe(
        'The voice lines the card brings, in the order the page shows them. Only 5-star cards have any.',
      ),
  });

  const Gacha = z.object({
    cardIds: z
      .array(id)
      .nullable()
      .describe(
        'Every card the gacha can give; null when the game does not publish the pool (selection gachas).',
      ),
    endAt: gachaTime.describe('When it closes; null for a permanent gacha.'),
    id,
    name: text,
    pickupCardIds: z
      .array(id)
      .describe('The cards with a raised rate, which the gacha is held for.'),
    startAt: gachaTime.describe('When it opens; null for a permanent gacha.'),
  });
  const Gachas = z
    .object({ gachas: z.array(Gacha) })
    .describe(
      'The gachas in the archive of the game’s gacha list, newest first and permanent ones last. Gachas before 2026-09-29 were not archived.',
    );

  const Member = z.object({
    aliases: z
      .array(z.string())
      .describe(
        'Other names the game gives the member, in every game locale whatever `locale` is: short names, English names and search keywords (readings such as `ときの そら`). Fan-made nicknames are not in the game data.',
      ),
    assetId: nullableId,
    color1: z.string().nullable(),
    id,
    images: memberImages.describe(
      'Paths of the member’s images under the assets domain: the icon and the decorations of the member’s card pages.',
    ),
    isPlayable: z.boolean(),
    name: text,
    order: int,
    productionId: nullableId,
    shortName: text,
  });
  const MemberGroup = z.object({
    characterIds: z.array(id),
    id,
    name: text,
    order: int,
  });
  const MemberTheme = z.object({
    assets: z.object({
      avatar: z.string().nullable(),
      logo: z.string().nullable(),
      motifLight: z.string().nullable(),
      motifMain: z.string().nullable(),
    }),
    color1: z.string(),
    color2: z.string(),
    color3: z.string(),
    color4: z.string(),
    id,
    images: images([
      'avatar',
      'icon32',
      'icon192',
      'icon512',
      'iconApple',
      'iconLogo',
      'iconMaskable192',
      'iconMaskable512',
      'logo',
      'motifLight',
      'motifMain',
    ]).describe(
      'Paths of the theme’s images under the assets domain: the logo is the member’s 4-star card thumbnail, and `icon…` are the site and app icons made from it (rounded 32, 192 and 512 px, maskable 192 and 512 px, the 180 px Apple touch icon and the 64 px header logo), null in data built before them. `assets` holds the same images as URLs of the earlier asset host and goes away with it.',
    ),
    name: text,
    order: int,
  });
  const Members = z.object({
    groups: z.array(MemberGroup),
    members: z.array(Member),
    themes: z.array(MemberTheme),
  });

  const cardName = z.object({ id, name: text });
  const picture = z.object({
    image: z.string().describe('Path under the assets domain.'),
    thumbnail: nullableId.describe(
      'Path of a small copy; null where none is stored.',
    ),
  });
  const localizedPicture = z.object({
    image: text.describe('Path of the picture in the game language asked for.'),
    thumbnail: text.nullable(),
  });
  const namedPicture = localizedPicture.extend({ id, name: text });
  const calendarDate = z.object({ day: int, month: int, year: int });

  const MemberProfile = z
    .object({
      birthday: calendarDate.omit({ year: true }),
      cards: int.describe('How many cards they have, removed ones included.'),
      comment: text.nullable().describe('Their one-line greeting.'),
      debut: calendarDate,
      description: text.nullable(),
      fanName: text.nullable().describe('What their fans are called.'),
      links: z.object({ x: nullableId, youtube: nullableId }),
      songs: z
        .array(
          z.object({
            atLaunch: z.boolean(),
            id,
            releasedAt: z.iso.datetime().nullable(),
          }),
        )
        .describe('The songs they sing, those not open yet included.'),
    })
    .describe('Who a playable member is.');
  const audio = nullableId.describe(
    'Path of the audio (FLAC) under the assets domain; null when the asset revision has no such file.',
  );
  const textJa = z
    .string()
    .describe('The Japanese original, whatever `game` is.');
  const MemberVoices = z
    .object({
      exchanges: z
        .array(
          z.object({
            exchanges: z.array(
              z.object({
                card: cardName
                  .nullable()
                  .describe(
                    'The card that brings the exchange; null for those every pair has.',
                  ),
                id,
                lines: z
                  .array(z.object({ audio, characterId: id, text, textJa }))
                  .describe('The two lines, in the order they are said.'),
              }),
            ),
            icon: nullableId,
            id: id.describe('The id of the partner.'),
            name: text,
          }),
        )
        .describe(
          'What the member and each partner say to each other when a live starts, by partner in the order of the member list.',
        ),
      music: nullableId.describe(
        'Path of the music of their profile in the game (AAC) under the assets domain.',
      ),
      voices: z
        .array(
          z.object({
            audio,
            category: z.enum(memberVoiceCategories),
            id,
            name: text.describe('What the game calls the line.'),
            text: text.describe('What is said, in the game’s translation.'),
            textJa,
          }),
        )
        .describe(
          'The lines of the game’s voice list that no card brings, by category and in the game’s order.',
        ),
    })
    .describe('What a playable member says, and their music.');
  const MemberPictures = z
    .object({
      art: picture.nullable(),
      birthdays: z
        .array(
          z.object({
            banner: localizedPicture.nullable(),
            date: z.iso.date(),
            login: localizedPicture.nullable(),
            title: namedPicture.nullable(),
          }),
        )
        .describe('The pictures of their birthdays in the game, newest first.'),
      faces: z
        .array(
          picture.extend({
            expression: z.enum(memberExpressions),
            number: int,
          }),
        )
        .describe('Their expressions in the stories.'),
      goods: z
        .array(
          picture.extend({
            id,
            item: picture
              .nullable()
              .describe(
                'The item to draw on the package in `image`; null where the package shows it already.',
              ),
            name: text,
          }),
        )
        .describe('What they hold or wear in the park.'),
      icons: z.array(picture.extend({ kind: z.enum(memberIconKinds) })),
      liveSkin: z
        .object({
          combo: picture.nullable(),
          preview: picture.nullable(),
          tap: picture
            .nullable()
            .describe('White on black, to be blended with what is behind it.'),
          words: z.array(picture.extend({ word: z.enum(liveSkinWords) })),
        })
        .describe('How a live looks with the member’s skin.'),
      outfits: z.object({
        live: z
          .array(
            picture.extend({
              card: cardName
                .nullable()
                .describe('The card that shows the outfit.'),
              id,
              name: text,
            }),
          )
          .describe('Outfits for lives.'),
        park: z
          .array(picture.extend({ id, name: text }))
          .describe('Outfits for the park.'),
      }),
      room: picture.nullable(),
      stickers: z
        .object({
          join: z
            .array(namedPicture)
            .describe(
              'Given on joining the membership, usable while it lasts.',
            ),
          medal: text
            .nullable()
            .describe('What the membership’s medal is called.'),
          trade: z
            .array(namedPicture)
            .describe('Traded for medals and kept afterwards.'),
        })
        .describe('The stickers of the member’s membership in the game.'),
      titles: z
        .array(
          namedPicture.extend({
            group: z
              .enum(memberTitleGroups)
              .describe(
                'How it is earned: `unlock` the member, their `rank` reaching `value`, `join` the membership, trade its `medal`s, be among the first `value` of the member’s `rating`, or their rating (`score`) reaching `value`.',
              ),
            size: z.enum(memberTitleSizes),
            value: nullableInt.describe(
              'The value to reach; for `medal`, the number of the title.',
            ),
          }),
        )
        .describe('The titles about the member.'),
    })
    .describe(
      'The pictures of a playable member. What the asset revision lacks is left out.',
    );

  const SearchIndex = z
    .object({
      documents: z.array(
        z.object({
          costume: z.string(),
          credit: z
            .string()
            .describe("A song's lyricists, composers and arrangers."),
          group: z
            .string()
            .describe("A member's groups, or a song's singer credit."),
          id: z.string().describe('`{kind}:{ref}`.'),
          kind: z.enum(['card', 'member', 'song']),
          member: z
            .string()
            .describe(
              "The names and aliases of a card's member or a song's singers.",
            ),
          name: z
            .string()
            .describe(
              "The name; a song's title also has its Japanese title and reading.",
            ),
          ref: z.string().describe('The id of the card, member or song.'),
        }),
      ),
    })
    .describe(
      'The searchable names of every member, card and song (upcoming songs included). Each text field holds the name in every game language, one per line; fields that do not apply are empty. Not projected by `game`.',
    );

  const themeTokens = z.object(
    Object.fromEntries(
      themeTokenNames.map((name) => [name, z.string()]),
    ) as Record<ThemeTokenName, z.ZodString>,
  );
  const Themes = z
    .object({
      themes: z.record(
        z.string(),
        z.object({ dark: themeTokens, light: themeTokens }),
      ),
    })
    .describe(
      'The generated colour tokens of every member theme, by member id, for light and dark mode.',
    );

  const ms = int.describe('Milliseconds from the song start.');
  const classCounts = z
    .tuple([int, int, int])
    .describe(
      'Combo events by score weight: `[weight 1 (taps, hold starts and ends), weight 1.05 (flicks), weight 0.1 (hold relays and ticks)]`.',
    );
  const MusicEfficiency = z
    .object({
      chartCoefficient: z.number(),
      comboBonus: z
        .number()
        .describe(
          'Combo bonus of a full combo averaged over the notes by weight (+1 % per 100 combo, at most +10 %), as a share.',
        ),
      counts: classCounts,
      fever: z
        .object({ counts: classCounts, end: ms, start: ms })
        .nullable()
        .describe('The multiplayer fever range (`0D`) and its notes.'),
      feverShare: z
        .number()
        .nullable()
        .describe('The fever range’s share of the weighted notes.'),
      multiplier: z.number().describe('Song coefficient × chart coefficient.'),
      score: int.describe(
        'Estimated score: 2.3 × 100,000 deck power × multiplier × (1 + comboBonus) × (1 + skillShare); all PERFECT, five 10 s special skills of +100 %.',
      ),
      skillShare: z
        .number()
        .describe(
          'Share of the weighted notes inside the five 10 s special skill windows.',
        ),
      skills: z
        .array(z.object({ counts: classCounts, start: ms }))
        .describe('The special skill windows (`0B` 1–5), 10 s each.'),
      songCoefficient: z
        .number()
        .describe('1 + live_score_coefficient_permil / 1000 × (level − 5).'),
    })
    .describe(
      'Score figures under fixed conditions, from the chart and the game’s note weights.',
    );
  const MusicDifficultyData = z.object({
    chartCoefficient: z.number(),
    efficiency: MusicEfficiency.nullable(),
    level: int,
    notes: int.describe('Full-combo count.'),
    stats: z
      .object({
        averageNps: z.number(),
        criticalNotes: int,
        groups: z
          .object({ flick: int, hold: int, tap: int })
          .describe(
            'The game’s three note groups; they add up to the combo. Hold: starts, ends, relays and ticks; flick: flicks and holds ending in a flick.',
          ),
        lastNote: z.number().describe('Seconds to the last note.'),
        peakNps: z
          .number()
          .describe('Most notes in any 2-second window, per second.'),
        scrollChanges: int,
      })
      .nullable()
      .describe('Null when the asset revision has no chart.'),
  });
  const MusicBpm = z.object({
    main: z.number(),
    max: z.number(),
    min: z.number(),
    segments: z.array(
      z.object({
        bpm: z.number(),
        end: z.number().nullable(),
        start: z.number(),
      }),
    ),
    variable: z
      .boolean()
      .describe(
        'True when a segment of at least 1 s is more than 5 % off the main BPM.',
      ),
  });
  const difficultyRecord = <T extends z.ZodType>(value: T) =>
    z.object({ easy: value, expert: value, hard: value, normal: value });
  const MusicListItem = z.object({
    atLaunch: z
      .boolean()
      .describe(
        'True for the songs the game had at launch; their `releasedAt` is a placeholder.',
      ),
    audio: z
      .string()
      .nullable()
      .describe('Path of the whole song as FLAC under the assets domain.'),
    bpm: MusicBpm.nullable(),
    category: z.enum(['cover', 'original']),
    characterIds: z.array(id),
    chorus: z.object({ end: ms, start: ms }).nullable(),
    copyright: z.string().nullable(),
    credits: z.object({
      arranger: text.nullable(),
      composer: text.nullable(),
      lyricist: text.nullable(),
    }),
    difficulties: difficultyRecord(MusicDifficultyData),
    id,
    images: images(['jacket', 'jacketThumbnail']),
    length: int.describe('Length of the song in seconds.'),
    mv: z.object({ live: z.boolean(), mv: z.boolean(), slides: int }),
    obtain: z.enum(['free', 'mainQuest', 'memberQuest', 'shop']),
    order: int,
    releasedAt: z.iso.datetime().nullable(),
    singer: text
      .nullable()
      .describe('The singer credit the game shows for the song.'),
    singerType: z.enum(['all', 'group', 'solo']),
    streamingMute: z
      .boolean()
      .describe('Muted while the game’s streamer mode is on.'),
    title: text,
    titleJa: z.string(),
    titleRubyJa: z.string(),
    unlock: text
      .nullable()
      .describe('The unlock condition of songs unlocked by a quest.'),
    youtubeUrl: z.string().nullable(),
  });
  const MusicList = z
    .object({ music: z.array(MusicListItem) })
    .describe(
      'Every song but the tutorial, in the game’s order, upcoming ones included.',
    );
  const Home = z.object({
    birthdays: z
      .array(
        z.object({
          assetId: nullableId,
          color1: z.string().nullable(),
          day: int,
          id,
          images: images(['icon']),
          month: int,
          name: text,
        }),
      )
      .describe(
        "Every member's birthday in calendar order. The reader picks the upcoming ones, so the response does not change within a data version.",
      ),
    newCards: z.object({
      addedAt: z.iso
        .datetime()
        .nullable()
        .describe(
          'When the batch was added. Null while no card has a known `addedAt`; the cards are then the eight with the highest `order`.',
        ),
      cards: z.array(CardListItem),
    }),
    newSongs: z
      .array(MusicListItem)
      .describe(
        "The songs the home page may show as new, newest release first: those opened within seven days when the data was built, any not open yet, and the latest day's songs. The reader shows those open within seven days of now, or else the latest open day's songs (`homeNewSongs`).",
      ),
    sections: z
      .array(z.enum(['birthdays', 'newCards', 'newSongs']))
      .describe('The home sections that have data, in display order.'),
  });

  const movie = z
    .object({ thumbnail: z.string().nullable(), video: z.string().nullable() })
    .nullable();
  const ChartScoring = z
    .object({
      classes: z
        .string()
        .describe(
          'One letter per combo event: `t` weight 1, `f` 1.05, `r` 0.1.',
        ),
      fever: z.tuple([ms, ms]).nullable(),
      feverCharge: z.tuple([ms, ms]).nullable(),
      skills: z.array(ms.nullable()),
      times: z
        .array(ms)
        .describe(
          'Time of every combo event in order. Hold ticks are spread over the holds by length: charts give their number, not their times.',
        ),
    })
    .nullable();
  const MusicDetail = z.object({
    media: z.object({
      live: movie,
      mv: movie,
      slides: z.array(
        z.object({
          image: z.string().nullable(),
          thumbnail: z.string().nullable(),
        }),
      ),
    }),
    music: MusicListItem,
    scoring: difficultyRecord(ChartScoring),
  });
  const ChartPreview = z
    .object({
      bpm: z.array(z.tuple([int, z.number()])),
      ghosts: z.array(
        z.object({
          color: z.string().regex(/^#[0-9A-F]{8}$/),
          points: z.array(z.array(z.number())),
        }),
      ),
      holds: z.array(z.array(z.array(z.number()))),
      lanes: int,
      markers: z.array(z.tuple([int, z.string(), int])),
      measures: z.array(int),
      notes: z.array(z.array(z.number())),
      speed: z.array(z.tuple([int, z.number()])),
      ticks: z.array(int),
      version: z.literal(4),
    })
    .describe(
      'A chart packed for drawing: `notes` `[ms, lane, width, kind(, 1 gold)]` with kind tap, flick, hold start, hold end, hold flick end, hold relay; `holds` paths of `[ms, lane, width(, ease 1 in / 2 out)]`; `ghosts` guide lines (not judged) as `#RRGGBBAA` colour and points packed like holds; `bpm` and `speed` `[ms, value]`; `measures` start times; `markers` `[ms, channel, value]`; `ticks` times of the attached hold relays (hit but not drawn).',
    );

  return {
    CardDetail,
    CardList,
    CardListItem,
    CardSkills,
    CardSkillText,
    ChartPreview,
    Gacha,
    Gachas,
    Home,
    Member,
    MemberGroup,
    MemberPictures,
    MemberProfile,
    Members,
    MemberTheme,
    MemberVoices,
    MusicDetail,
    MusicList,
    MusicListItem,
    SearchIndex,
    SkillDescription,
    Themes,
  };
}

/** The payload schemas of the data files, with every locale. */
export const payloadSchemas = createPayloadSchemas(localizedTextSchema);

// The schemas must describe exactly the types the readers produce.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Inferred<K extends keyof typeof payloadSchemas> = z.infer<
  (typeof payloadSchemas)[K]
>;
export const payloadSchemasMatchTypes: [
  Same<Inferred<'CardList'>, CardListPayload>,
  Same<Inferred<'CardDetail'>, CardDetailPayload>,
  Same<Inferred<'Gachas'>, GachasPayload>,
  Same<Inferred<'Home'>, HomePayload>,
  Same<Inferred<'Member'>, CharacterListItemData>,
  Same<Inferred<'MemberGroup'>, MemberGroup>,
  Same<Inferred<'MemberPictures'>, MemberPicturesPayload>,
  Same<Inferred<'MemberProfile'>, MemberProfilePayload>,
  Same<Inferred<'MemberVoices'>, MemberVoicesPayload>,
  Same<Inferred<'MemberTheme'>, MemberTheme>,
  Same<Inferred<'SearchIndex'>, SearchIndexPayload>,
  Same<Inferred<'Themes'>, ThemesPayload>,
  Same<Inferred<'MusicList'>, MusicListPayload>,
  Same<Inferred<'MusicDetail'>, MusicDetailPayload>,
  Same<Inferred<'ChartPreview'>, ChartPreview>,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
];
