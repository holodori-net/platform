import type { ProfileGetUserProfileDetailResponse } from '@holodori-net/apis';

/** An in-game profile with made-up values, everything public. */
export function gameResponse(
  playerId: string,
  info: Record<string, unknown> = {},
  detail: Record<string, unknown> = {},
): ProfileGetUserProfileDetailResponse {
  const ALL = 1;
  return {
    userProfileDetailInfo: {
      achievementClearCount: 12,
      characterLevels: [
        { characterId: 'chr-00001', level: 3 },
        { characterId: 'chr-00002', level: 7 },
      ],
      comboCardGameAverageRankPercent: 40,
      comboCardGameChipDiffTotalQuantity: 5n,
      highestLiveDeckEvaluationLiveDeck: {
        characterId: 'chr-00001',
        costumeId: 'cos-1',
        liveDeckEvaluationRankPlusValue: 2,
        liveDeckEvaluationRankType: 5,
        liveDeckEvaluationValue: 1000n,
        liveDeckPositions: [
          {
            cardId: 'card-1',
            level: 80,
            position: 1,
            potentialUpgradeCount: 4,
          },
        ],
      },
      liveAllPerfectResults: [{ count: 0, musicDifficultyType: 1 }],
      liveClearResults: [
        { count: 9, musicDifficultyType: 1 },
        { count: 4, musicDifficultyType: 4 },
      ],
      liveFullComboResults: [{ count: 2, musicDifficultyType: 1 }],
      miniGameResults: [{ resultType: 10, value: 109n }],
      permanentLiveTowerClearedStageNumber: 0,
      publicUserId: playerId,
      topMusicHighestScoreRatingInfos: [
        { characterId: 'chr-00002', value: 70n },
      ],
      totalMusicHighestScoreRatingValue: 700n,
      ...detail,
      userProfileInfo: {
        achievementPublishScopeType: ALL,
        characterRankPublishScopeType: ALL,
        customPaletteBackgroundCardId: '',
        customPaletteBackgroundCardPotentialUpgradeCount: 0,
        customPaletteImageUrl: 'https://img.example/a.jpg',
        emblemPositions: [{ emblemId: 'emblem-1', position: 1 }],
        emblemPublishScopeType: ALL,
        fanMarkId: 'fan-1',
        highestLiveDeckEvaluationPublishScopeType: ALL,
        isPublicUserIdPublish: true,
        level: 52,
        liveResultPublishScopeType: ALL,
        liveTowerPublishScopeType: ALL,
        loginStatusLastUpdatedTime: 1_800_000_000_000n,
        message: 'hello',
        miniGameResultPublishScopeType: ALL,
        multiGameUnpublishedUserName: '',
        musicHighestScoreRatingPublishScopeType: ALL,
        name: 'Player',
        parkCharacterId: 'chr-00015',
        sdCostumeHairAccessoryId: '',
        sdCostumeId: '',
        ...info,
      },
    },
  } as unknown as ProfileGetUserProfileDetailResponse;
}
