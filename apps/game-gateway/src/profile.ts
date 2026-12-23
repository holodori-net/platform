import type { ProfileGetUserProfileDetailResponse } from '@holodori-net/apis';

import { LiveDeckRankType } from '@holodori-net/apis/protos/enums/live_deck_rank_type.gen_pb';
import { MusicDifficultyType } from '@holodori-net/apis/protos/enums/music_difficulty_type.gen_pb';
import { ProfileMiniGameResultType } from '@holodori-net/apis/protos/enums/profile_mini_game_result_type.gen_pb';
import { ProfilePublishScopeType } from '@holodori-net/apis/protos/enums/profile_publish_scope_type.gen_pb';

export interface Emblem {
  emblemId: string;
  position: number;
}

/**
 * The parts of an in-game profile without a column of their own. A section
 * that the player does not show to everyone is null, never 0 or empty.
 */
export interface PlayerProfile {
  achievements: null | number;
  /** Live results, one count per difficulty (`EASY`, …). */
  allPerfects: null | Record<string, number>;
  /** The card behind the profile picture. */
  background: null | { cardId: string; potential: number };
  cardGame: null | { averageRankPercent: number; chips: number };
  clears: null | Record<string, number>;
  fullCombos: null | Record<string, number>;
  lastOnlineAt: null | string;
  liveTower: null | number;
  /** Level by member id. */
  memberLevels: null | Record<string, number>;
  /** Best result by mini game. */
  miniGames: null | Record<string, number>;
  /** The name shown in multi lives when the player hides the real one. */
  multiGameName: null | string;
  sdCostumeId: null | string;
  sdHairAccessoryId: null | string;
  topDeck: null | {
    cards: {
      cardId: string;
      level: number;
      position: number;
      potential: number;
    }[];
    costumeId: string;
    evaluation: number;
    memberId: string;
    plus: number;
    rank: string;
  };
  /** The members with the highest song rating. */
  topMembers: { memberId: string; rating: number }[] | null;
}

/** What one look at a player's in-game profile gives. */
export interface PlayerSnapshot {
  avatarSourceUrl: null | string;
  emblems: Emblem[] | null;
  fanMarkId: null | string;
  idPublic: boolean;
  level: number;
  name: string;
  oshiMemberId: null | string;
  playerId: string;
  profile: PlayerProfile;
  rating: null | number;
  statusText: string;
}

/** What is followed over time; everything except when the player was online. */
export type HistoryFields = Omit<
  PlayerSnapshot & PlayerProfile,
  'lastOnlineAt' | 'playerId' | 'profile'
>;

/** The fields in which two states of a player differ; see `difference`. */
export type HistoryChanges = {
  [K in keyof HistoryFields]?: K extends (typeof MAPS)[number]
    ? null | Record<string, null | number>
    : HistoryFields[K];
};

const MAPS = [
  'allPerfects',
  'clears',
  'fullCombos',
  'memberLevels',
  'miniGames',
] as const satisfies readonly (keyof HistoryFields)[];

const isMap = (key: string): boolean =>
  (MAPS as readonly string[]).includes(key);

const orNull = (value: string) => value || null;

/** Reads the game's answer; null when it holds no player. */
export function readProfile(
  response: ProfileGetUserProfileDetailResponse,
): null | PlayerSnapshot {
  const detail = response.userProfileDetailInfo;
  const info = detail?.userProfileInfo;
  if (!detail?.publicUserId || !info) return null;
  const shown = <T>(scope: ProfilePublishScopeType, value: () => T) =>
    scope === ProfilePublishScopeType.ALL ? value() : null;
  const results = (rows: typeof detail.liveClearResults) =>
    shown(info.liveResultPublishScopeType, () =>
      Object.fromEntries(
        rows.map((row) => [
          MusicDifficultyType[row.musicDifficultyType] ??
            String(row.musicDifficultyType),
          row.count,
        ]),
      ),
    );
  const deck = detail.highestLiveDeckEvaluationLiveDeck;
  return {
    avatarSourceUrl: orNull(info.customPaletteImageUrl),
    emblems: shown(info.emblemPublishScopeType, () =>
      info.emblemPositions.map(({ emblemId, position }) => ({
        emblemId,
        position,
      })),
    ),
    fanMarkId: orNull(info.fanMarkId),
    idPublic: info.isPublicUserIdPublish,
    level: info.level,
    name: info.name,
    oshiMemberId: orNull(info.parkCharacterId),
    playerId: detail.publicUserId,
    profile: {
      achievements: shown(
        info.achievementPublishScopeType,
        () => detail.achievementClearCount,
      ),
      allPerfects: results(detail.liveAllPerfectResults),
      background: info.customPaletteBackgroundCardId
        ? {
            cardId: info.customPaletteBackgroundCardId,
            potential: info.customPaletteBackgroundCardPotentialUpgradeCount,
          }
        : null,
      cardGame: shown(info.miniGameResultPublishScopeType, () => ({
        averageRankPercent: detail.comboCardGameAverageRankPercent,
        chips: Number(detail.comboCardGameChipDiffTotalQuantity),
      })),
      clears: results(detail.liveClearResults),
      fullCombos: results(detail.liveFullComboResults),
      lastOnlineAt:
        info.loginStatusLastUpdatedTime > 0n
          ? new Date(Number(info.loginStatusLastUpdatedTime)).toISOString()
          : null,
      liveTower: shown(
        info.liveTowerPublishScopeType,
        () => detail.permanentLiveTowerClearedStageNumber,
      ),
      memberLevels: shown(info.characterRankPublishScopeType, () =>
        Object.fromEntries(
          detail.characterLevels.map(({ characterId, level }) => [
            characterId,
            level,
          ]),
        ),
      ),
      miniGames: shown(info.miniGameResultPublishScopeType, () =>
        Object.fromEntries(
          detail.miniGameResults.map(({ resultType, value }) => [
            ProfileMiniGameResultType[resultType] ?? String(resultType),
            Number(value),
          ]),
        ),
      ),
      multiGameName: orNull(info.multiGameUnpublishedUserName),
      sdCostumeId: orNull(info.sdCostumeId),
      sdHairAccessoryId: orNull(info.sdCostumeHairAccessoryId),
      topDeck: shown(info.highestLiveDeckEvaluationPublishScopeType, () =>
        deck
          ? {
              cards: deck.liveDeckPositions.map((card) => ({
                cardId: card.cardId,
                level: card.level,
                position: card.position,
                potential: card.potentialUpgradeCount,
              })),
              costumeId: deck.costumeId,
              evaluation: Number(deck.liveDeckEvaluationValue),
              memberId: deck.characterId,
              plus: deck.liveDeckEvaluationRankPlusValue,
              rank:
                LiveDeckRankType[deck.liveDeckEvaluationRankType] ??
                String(deck.liveDeckEvaluationRankType),
            }
          : null,
      ),
      topMembers: shown(info.musicHighestScoreRatingPublishScopeType, () =>
        detail.topMusicHighestScoreRatingInfos.map(
          ({ characterId, value }) => ({
            memberId: characterId,
            rating: Number(value),
          }),
        ),
      ),
    },
    rating: shown(info.musicHighestScoreRatingPublishScopeType, () =>
      Number(detail.totalMusicHighestScoreRatingValue),
    ),
    statusText: info.message,
  };
}

export function historyFields(
  snapshot: Omit<PlayerSnapshot, 'playerId'>,
): HistoryFields {
  const { lastOnlineAt, ...profile } = snapshot.profile;
  void lastOnlineAt;
  return {
    ...profile,
    avatarSourceUrl: snapshot.avatarSourceUrl,
    emblems: snapshot.emblems,
    fanMarkId: snapshot.fanMarkId,
    idPublic: snapshot.idPublic,
    level: snapshot.level,
    name: snapshot.name,
    oshiMemberId: snapshot.oshiMemberId,
    rating: snapshot.rating,
    statusText: snapshot.statusText,
  };
}

/** The JSON text of a value with its keys in one order, for comparing. */
const text = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : item,
  );
const same = (a: unknown, b: unknown) => text(a ?? null) === text(b ?? null);

/**
 * What turns `from` into `to`: the differing fields with their values in
 * `to`. Of maps that both have, only the differing entries, where null stands
 * for an entry that `to` does not have. Empty when nothing differs.
 */
export function difference(
  from: HistoryFields,
  to: HistoryFields,
): HistoryChanges {
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(to)) {
    const old = from[key as keyof HistoryFields];
    if (same(old, value)) continue;
    changes[key] = value;
    if (!isMap(key) || !old || !value) continue;
    const [before, after] = [old, value] as Record<string, number>[];
    changes[key] = Object.fromEntries(
      Object.keys({ ...before, ...after })
        .filter((entry) => before![entry] !== after![entry])
        .map((entry) => [entry, after![entry] ?? null]),
    );
  }
  return changes as HistoryChanges;
}

/** Applies what `difference` found: `to` again, from `from`. */
export function applyChanges(
  from: HistoryFields,
  changes: HistoryChanges,
): HistoryFields {
  const to: Record<string, unknown> = { ...from, ...changes };
  for (const key of MAPS)
    if (from[key] && changes[key])
      to[key] = Object.fromEntries(
        Object.entries({ ...from[key], ...changes[key] }).filter(
          ([, value]) => value !== null,
        ),
      );
  return to as unknown as HistoryFields;
}
