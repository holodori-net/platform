<script setup lang="ts">
import type { ChartScoring } from '@holodori/game-data/charts/scoring';
import type {
  MusicDifficulty,
  MusicDifficultyData,
} from '@holodori/game-data/model/music';

import type { MembersResponse } from '~/utils/api-types';
import type { MusicDetailResponse } from '~/utils/music-detail';

import { memberUrlId } from '~/composables/useCardFilters';
import { useAssetUrl } from '~/utils/game-assets';
import { type MusicItem } from '~/utils/music';
import { otherSongTables } from '~/utils/music-detail';

const route = useRoute();
const { game, path, site, t } = useSite();
const d = useMusicDetailText();
const musicText = useMusicText();
const asset = useAssetUrl();
const id = computed(() => String(route.params.id));

const baseURL = apiBase();
const { data, error, pending, refresh } = await useAsyncData(
  () => `music-${game.value}-${id.value}`,
  async () => {
    const query = { game: game.value };
    const detail = await $fetch<MusicDetailResponse>(
      `/music/${encodeURIComponent(id.value)}`,
      { baseURL, query, retry: 1 },
    );
    // The singers' names and the other songs decorate the page; it stands
    // without them, so their failures leave those parts out.
    const [members, list] = await Promise.all([
      $fetch<Pick<MembersResponse, 'members'>>('/members', {
        baseURL,
        query,
      }).catch(() => null),
      $fetch<{ music: MusicItem[] }>('/music', { baseURL, query }).catch(
        () => null,
      ),
    ]);
    return {
      detail,
      members: Object.fromEntries(
        (members?.members ?? []).map((member) => [
          member.id,
          {
            color: member.color1 ? `#${member.color1}` : null,
            iconPath: member.images.icon ?? null,
            name: member.name,
          },
        ]),
      ),
      songs: list?.music ?? [],
    };
  },
  // Lazy: opened in the browser, the page draws its skeleton at once; the
  // server still renders it with its data.
  { lazy: true, watch: [id, game] },
);
const loading = useLoading(() => pending.value && !data.value);
const failed = computed(
  () => loading.view.value.timedOut && pending.value && !data.value,
);
const waiting = computed(
  () =>
    !failed.value &&
    (loading.view.value.skeleton || (pending.value && !data.value)),
);

const notFound = computed(() => error.value?.statusCode === 404);
if (import.meta.server && error.value) {
  const event = useRequestEvent();
  if (event) setResponseStatus(event, notFound.value ? 404 : 503);
}

const detail = computed(() => data.value?.detail);
const music = computed(() => detail.value?.music);
const members = computed(() =>
  Object.fromEntries(
    Object.entries(data.value?.members ?? {}).map(([key, member]) => [
      key,
      { color: member.color, icon: asset(member.iconPath), name: member.name },
    ]),
  ),
);
const audio = computed(() => asset(music.value?.audio));
// The JSON projection widens tuples to arrays; the data keeps their shape.
const difficulties = computed(
  () =>
    music.value?.difficulties as
      Record<MusicDifficulty, MusicDifficultyData> | undefined,
);
const scoring = computed(
  () =>
    detail.value?.scoring as
      Record<MusicDifficulty, ChartScoring | null> | undefined,
);

useShareMeta(() => ({
  description: music.value
    ? d('meta.description', {
        obtain: musicText(`obtain.${music.value.obtain}`),
        singer: music.value.singer ?? '',
        title: music.value.title,
      })
    : null,
  // One image per song (P2OgMusicDetail).
  image: music.value
    ? {
        alt: music.value.title,
        image: {
          game: game.value,
          id: music.value.id,
          kind: 'song',
          site: site.value,
        },
      }
    : undefined,
  noindex: notFound.value,
  title: music.value
    ? music.value.title
    : error.value
      ? d(notFound.value ? 'notFound.title' : 'error.title')
      : d('list.title'),
  url: notFound.value ? null : undefined,
}));

/** The difficulty both tables and the chart preview show. */
const difficulty = ref<MusicDifficulty>('expert');
watch(id, () => (difficulty.value = 'expert'));

const others = computed(() =>
  music.value
    ? otherSongTables(music.value, data.value?.songs ?? [], Date.now()).map(
        (table) => ({
          ...table,
          filter: `${path('/music')}?chr=${memberUrlId(table.characterId)}`,
          name: members.value[table.characterId]?.name ?? table.characterId,
        }),
      )
    : [],
);
</script>

<template>
  <div class="page-stack music-detail">
    <template v-if="waiting">
      <nav class="breadcrumb" :aria-label="d('breadcrumb.label')">
        <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
        <NuxtLink :to="path('/music')">{{ d('list.title') }}</NuxtLink> /
        <span
          class="sk music-detail__sk-crumb"
          :class="{ 'is-hidden': !loading.view.value.skeleton }"
          aria-hidden="true"
        />
      </nav>
      <LoadingState :shown="loading.view.value.skeleton">
        <div class="music-detail__sk-hero">
          <div class="music-detail__sk-media">
            <span class="sk music-detail__sk-jacket" />
            <span class="sk" style="height: 66px; border-radius: 14px" />
          </div>
          <div class="music-detail__sk-text">
            <span class="sk" style="width: 30%; height: 14px" />
            <span
              class="sk"
              style="width: 70%; height: 34px; border-radius: 8px"
            />
            <div class="music-detail__sk-row">
              <span
                class="sk"
                style="width: 120px; height: 36px; border-radius: 999px"
              />
            </div>
            <div class="music-detail__sk-row">
              <span class="sk" style="width: 64px; height: 26px" />
              <span class="sk" style="width: 72px; height: 26px" />
              <span class="sk" style="width: 40px; height: 26px" />
            </div>
            <div class="music-detail__sk-info">
              <div v-for="column in 2" :key="column">
                <div
                  v-for="row in 4 - column + 1"
                  :key="row"
                  class="music-detail__sk-line"
                >
                  <span class="sk" style="width: 48px; height: 14px" />
                  <span
                    class="sk"
                    :style="{
                      width: `${40 + ((row * 13 + column * 7) % 30)}%`,
                      height: '14px',
                    }"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        <section class="music-detail__section">
          <h2>{{ d('diff.title') }}</h2>
          <div class="music-detail__sk-table">
            <div class="music-detail__sk-grid music-detail__sk-heads">
              <span style="padding: 12px">
                <span class="sk" style="width: 32px; height: 14px" />
              </span>
              <div v-for="n in 4" :key="n" class="music-detail__sk-head">
                <span
                  class="sk"
                  style="width: 56px; height: 20px; border-radius: 999px"
                />
                <span class="sk" style="width: 36px; height: 32px" />
              </div>
            </div>
            <div
              v-for="row in 6"
              :key="row"
              class="music-detail__sk-grid music-detail__sk-cells"
            >
              <span style="padding-left: 12px">
                <span class="sk" style="width: 64px; height: 14px" />
              </span>
              <span v-for="n in 4" :key="n" class="music-detail__sk-cell">
                <span class="sk" style="width: 40px; height: 14px" />
              </span>
            </div>
          </div>
        </section>
        <section class="music-detail__section">
          <h2>{{ d('eff.title') }}</h2>
          <span class="sk" style="height: 420px; border-radius: 14px" />
        </section>
      </LoadingState>
    </template>
    <MusicDetailState
      v-else-if="
        failed || error || !detail || !music || !difficulties || !scoring
      "
      :kind="notFound ? 'notFound' : 'error'"
      @retry="loading.retry(refresh)"
    />
    <template v-else>
      <nav class="breadcrumb" :aria-label="d('breadcrumb.label')">
        <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
        <NuxtLink :to="path('/music')">{{ d('list.title') }}</NuxtLink> /
        {{ music.title }}
      </nav>
      <MusicDetailHero :audio="audio" :members="members" :music="music" />
      <section class="music-detail__section" aria-labelledby="music-diff-title">
        <h2 id="music-diff-title">{{ d('diff.title') }}</h2>
        <MusicDetailDifficulties
          v-model:difficulty="difficulty"
          :difficulties="difficulties"
        />
        <MusicChart v-model:difficulty="difficulty" :music="music" />
      </section>
      <MusicDetailEfficiency
        v-model:difficulty="difficulty"
        :difficulties="difficulties"
        :length="music.length"
        :scoring="scoring"
      />
      <MusicDetailMedia
        :audio="audio"
        :length="music.length"
        :media="detail.media"
        :music-id="music.id"
        :title="music.title"
      />
      <section
        v-for="table in others"
        :key="table.characterId"
        class="music-detail__section"
        :aria-labelledby="`music-others-${table.characterId}`"
      >
        <div class="music-detail__others-head">
          <h2 :id="`music-others-${table.characterId}`">
            {{ d('others.title', { name: table.name })
            }}<span class="music-detail__count">{{
              d('others.count', { n: table.songs.length })
            }}</span>
          </h2>
          <NuxtLink :to="table.filter" class="music-detail__filter"
            >{{ d('others.filter') }}<LinkArrow
          /></NuxtLink>
        </div>
        <MusicTrackTable
          :highlight-character-id="table.characterId"
          :members="members"
          :songs="table.songs"
        />
      </section>
    </template>
  </div>
</template>

<style scoped>
.music-detail {
  gap: 36px;
}
.music-detail > .breadcrumb {
  margin-bottom: -20px;
}
.music-detail__section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.music-detail__section h2 {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
}
.music-detail__others-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.music-detail__count {
  margin-left: 8px;
  font-size: 14px;
  font-weight: 400;
  color: var(--text-muted);
}
.music-detail__filter {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-brand);
  text-decoration: none;
}
@media (hover: hover) {
  .music-detail__filter:hover {
    text-decoration: underline;
  }
}
.music-detail__filter:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 4px;
}

/* Skeleton (P2LoadingMusicDetail): the hero's two columns, the difficulty
   table's head and rows, then the efficiency block. */
.music-detail__sk-crumb {
  display: inline-block;
  width: 120px;
  height: 12px;
  vertical-align: middle;
}
.music-detail__sk-hero {
  display: grid;
  grid-template-columns: 360px minmax(0, 1fr);
  gap: 40px;
}
.music-detail__sk-media,
.music-detail__sk-text {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.music-detail__sk-jacket {
  aspect-ratio: 1;
  border-radius: 16px;
}
.music-detail__sk-row {
  display: flex;
  gap: 8px;
}
.music-detail__sk-info {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 32px;
}
.music-detail__sk-line {
  display: grid;
  grid-template-columns: 72px 1fr;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--border);
}
.music-detail__sk-line:last-child {
  border-bottom: 1px solid var(--border);
}
.music-detail__sk-table {
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  overflow: hidden;
}
.music-detail__sk-grid {
  display: grid;
  grid-template-columns: 160px repeat(4, minmax(0, 1fr));
  align-items: center;
}
.music-detail__sk-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 12px 6px 10px;
  border-top: 4px solid var(--border);
}
.music-detail__sk-cells {
  padding: 12px 0;
  border-top: 1px solid var(--border);
}
.music-detail__sk-cell {
  display: flex;
  justify-content: center;
}
@media (max-width: 900px) {
  .music-detail__sk-hero {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
  .music-detail__sk-media {
    max-width: 420px;
  }
}
@media (max-width: 640px) {
  .music-detail {
    gap: 28px;
  }
  .music-detail__sk-media {
    max-width: none;
  }
  .music-detail__sk-info {
    grid-template-columns: minmax(0, 1fr);
  }
  .music-detail__sk-info
    > :not(:last-child)
    > .music-detail__sk-line:last-child {
    border-bottom: 0;
  }
  .music-detail__sk-grid {
    grid-template-columns: 76px repeat(4, minmax(0, 1fr));
  }
}
</style>
