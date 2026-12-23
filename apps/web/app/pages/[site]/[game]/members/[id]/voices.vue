<script setup lang="ts">
import type { MemberVoicesPayload } from '@holodori/game-data/model/member-pages';

import type { CardsResponse, Projected } from '~/utils/api-types';
import type { MemberPageProps } from '~/utils/member-page';

/** 語音與音樂 of a member (P8MemberVoice). */
const props = defineProps<MemberPageProps>();
const { game } = useSite();
const m = useMemberText();
const asset = useAssetUrl();
const baseURL = apiBase();
const { data, error, pending, refresh } = await useAsyncData(
  () => `member-voices-${game.value}-${props.memberId}`,
  async () => {
    const query = { game: game.value };
    const [voices, list] = await Promise.all([
      readMemberPart<Projected<MemberVoicesPayload>>(props.memberId, 'voices', {
        baseURL,
        query,
      }),
      // Only for the links to the cards with lines of their own.
      $fetch<Pick<CardsResponse, 'cards'>>('/cards', {
        baseURL,
        query: { ...query, fields: 'cards' },
      }).catch(() => null),
    ]);
    return {
      cards: (list?.cards ?? [])
        .filter((card) => card.characterId === props.memberId)
        .filter((card) => card.rarity === 5)
        .sort((a, b) => b.order - a.order)
        .map(({ id, name }) => ({ id, name })),
      voices,
    };
  },
  { lazy: true, watch: [() => props.memberId, game] },
);
const loading = useLoading(() => pending.value && !data.value);
const failed = computed(
  () => !data.value && (Boolean(error.value) || loading.view.value.timedOut),
);
const voices = computed(() => data.value?.voices ?? null);
const { on, shown, translated } = useJapaneseText();
const speaker = computed(() => ({
  icon: props.member?.icon ?? null,
  id: props.memberId,
  name: props.member?.name ?? '',
}));
const empty = computed(
  () =>
    !voices.value?.music &&
    !voices.value?.voices.length &&
    !voices.value?.exchanges.length,
);
</script>

<template>
  <div class="member-sections">
    <PartError
      v-if="failed"
      :title="m('voices.failed')"
      @retry="loading.retry(refresh)"
    />
    <LoadingState
      v-else-if="!data || loading.view.value.skeleton"
      :label="m('voices.loading')"
      :shown="loading.view.value.skeleton"
    >
      <div class="member-sections">
        <span class="sk member-sections__sk" style="height: 122px" />
        <span class="sk member-sections__sk" style="height: 420px" />
        <span class="sk member-sections__sk" style="height: 340px" />
      </div>
    </LoadingState>
    <p v-else-if="empty" class="member-sections__empty">
      {{ m('voices.empty') }}
    </p>
    <template v-else-if="voices">
      <MemberMusic
        v-if="voices.music"
        :key="voices.music"
        :src="asset(voices.music)!"
      />
      <MemberVoices
        :cards="data.cards"
        :japanese="shown"
        :lines="voices.voices"
      >
        <template #switch>
          <JapaneseSwitch v-if="translated" v-model="on" />
        </template>
      </MemberVoices>
      <MemberExchanges
        :japanese="shown"
        :member="speaker"
        :partners="voices.exchanges"
      />
    </template>
  </div>
</template>
