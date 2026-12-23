<script setup lang="ts">
import type { MemberPicturesPayload } from '@holodori/game-data/model/member-pages';

import type { Projected } from '~/utils/api-types';
import type { MemberPageProps } from '~/utils/member-page';

import { gallerySections } from '~/utils/member-gallery';

/** 圖片 of a member (P8MemberGallery): every picture the game has of them. */
const props = defineProps<MemberPageProps>();
const { game, site } = useSite();
const m = useMemberText();
const baseURL = apiBase();
const { data, error, pending, refresh } = await useAsyncData(
  () => `member-pictures-${game.value}-${props.memberId}`,
  async () => ({
    pictures: await readMemberPart<Projected<MemberPicturesPayload>>(
      props.memberId,
      'pictures',
      { baseURL, query: { game: game.value } },
    ),
  }),
  { lazy: true, watch: [() => props.memberId, game] },
);
const loading = useLoading(() => pending.value && !data.value);
const failed = computed(
  () => !data.value && (Boolean(error.value) || loading.view.value.timedOut),
);
const sections = computed(() =>
  data.value?.pictures
    ? gallerySections(data.value.pictures, props.member?.name ?? '', site.value)
    : [],
);
</script>

<template>
  <div class="member-sections">
    <PartError
      v-if="failed"
      :title="m('pictures.failed')"
      @retry="loading.retry(refresh)"
    />
    <LoadingState
      v-else-if="!data || loading.view.value.skeleton"
      :label="m('pictures.loading')"
      :shown="loading.view.value.skeleton"
    >
      <div class="member-sections">
        <span class="sk member-sections__sk" style="height: 40px" />
        <span class="sk member-sections__sk" style="height: 480px" />
        <div class="member-sections__sk-tiles">
          <span v-for="n in 8" :key="n" class="sk member-sections__sk" />
        </div>
      </div>
    </LoadingState>
    <p v-else-if="!sections.length" class="member-sections__empty">
      {{ m('pictures.empty') }}
    </p>
    <MemberGallery v-else :key="memberId" :sections="sections" />
  </div>
</template>
