<script setup lang="ts">
import type { CardsResponse } from '~/utils/api-types';
import type { MemberPageProps } from '~/utils/member-page';

import { memberUrlId } from '~/composables/useCardFilters';
import { isReleased, type MusicItem } from '~/utils/music';

/** 資料 of a member (P8Member): cards, songs, introduction and colors. */
const props = defineProps<MemberPageProps>();
const { game, path } = useSite();
const m = useMemberText();
const asset = useAssetUrl();
const baseURL = apiBase();
const { data, pending, refresh } = await useAsyncData(
  () => `member-overview-${game.value}-${props.memberId}`,
  async () => {
    const query = { game: game.value };
    // Null for a list that could not be read: the other part stands.
    const [list, music] = await Promise.all([
      $fetch<Pick<CardsResponse, 'cards'>>('/cards', {
        baseURL,
        query: { ...query, fields: 'cards' },
      }).catch(() => null),
      $fetch<{ music: MusicItem[] }>('/music', { baseURL, query }).catch(
        () => null,
      ),
    ]);
    // The songs they sing that are open (P2Member 5), newest first.
    const now = Date.now();
    const releasedTime = (song: MusicItem) =>
      song.atLaunch || !song.releasedAt ? 0 : Date.parse(song.releasedAt);
    return {
      cards:
        list?.cards
          .filter((card) => card.characterId === props.memberId)
          .sort((a, b) => b.rarity - a.rarity || b.order - a.order) ?? null,
      songs:
        music?.music
          .filter(
            (song) =>
              song.characterIds.includes(props.memberId) &&
              isReleased(song, now),
          )
          .sort(
            (a, b) => releasedTime(b) - releasedTime(a) || b.order - a.order,
          ) ?? null,
    };
  },
  { lazy: true, watch: [() => props.memberId, game] },
);
const loading = useLoading(() => pending.value && !data.value);
const waiting = computed(
  () =>
    loading.view.value.skeleton ||
    (pending.value && !data.value && !loading.view.value.timedOut),
);
const cards = computed(() => data.value?.cards ?? []);
const songs = computed(() => data.value?.songs ?? []);
const singerIcons = computed(() =>
  Object.fromEntries(
    songs.value
      .flatMap((song) => song.characterIds)
      .flatMap((id) => {
        const singer = props.singers[id];
        return singer
          ? [
              [
                id,
                {
                  color: singer.color,
                  icon: asset(singer.iconPath),
                  name: singer.name,
                },
              ],
            ]
          : [];
      }),
  ),
);
const chr = computed(() => ({ chr: memberUrlId(props.memberId) }));
const inList = computed(() => ({ path: path('/cards'), query: chr.value }));
const songsInList = computed(() => ({
  path: path('/music'),
  query: chr.value,
}));
const palette = computed(() => {
  const names = [
    m('palette.main'),
    m('palette.accent1'),
    m('palette.accent2'),
    m('palette.button'),
  ];
  return (props.colors ?? []).map((color, index) => ({
    color,
    name: names[index]!,
  }));
});
</script>

<template>
  <div class="member-overview">
    <div class="member-overview__main">
      <LoadingState
        v-if="waiting"
        :label="m('profile.loading')"
        :shown="loading.view.value.skeleton"
      >
        <section class="member-cards">
          <div class="member-cards__head">
            <h2>
              {{ m('cards.label')
              }}<span class="sk member-overview__sk-count" />
            </h2>
          </div>
          <div class="member-cards__grid">
            <CardTileSkeleton v-for="n in 4" :key="n" />
          </div>
        </section>
      </LoadingState>
      <PartError
        v-else-if="!data"
        :title="m('profile.failed')"
        @retry="loading.retry(refresh)"
      />
      <template v-else>
        <section class="member-cards">
          <div class="member-cards__head">
            <h2>
              {{
                data.cards
                  ? m('cards.title', { n: cards.length })
                  : m('cards.label')
              }}
            </h2>
            <NuxtLink v-if="cards.length" :to="inList"
              >{{ m('cards.inList') }}<LinkArrow
            /></NuxtLink>
          </div>
          <PartError
            v-if="!data.cards"
            :title="m('profile.failed')"
            @retry="loading.retry(refresh)"
          />
          <div v-else-if="cards.length" class="member-cards__grid">
            <CardTile v-for="card in cards" :key="card.id" :card="card" />
          </div>
          <p v-else class="member-cards__empty">{{ m('cards.empty') }}</p>
        </section>
        <section v-if="songs.length || !data.songs" class="member-songs">
          <div class="member-cards__head">
            <h2>
              {{
                data.songs
                  ? m('songs.title', { n: songs.length })
                  : m('songs.label')
              }}
            </h2>
            <NuxtLink v-if="songs.length" :to="songsInList"
              >{{ m('songs.inList') }}<LinkArrow
            /></NuxtLink>
          </div>
          <PartError
            v-if="!data.songs"
            :title="m('songs.failed')"
            @retry="loading.retry(refresh)"
          />
          <MusicTrackTable
            v-else
            :highlight-character-id="memberId"
            :members="singerIcons"
            :songs="songs"
          />
        </section>
      </template>
    </div>
    <aside v-if="profile || palette.length" class="member-overview__aside">
      <MemberProfile v-if="profile" :profile="profile" />
      <section v-if="palette.length" class="member-palette">
        <h2>{{ m('palette.title') }}</h2>
        <ul>
          <li v-for="entry in palette" :key="entry.name">
            <span
              class="member-palette__swatch"
              :style="{ background: entry.color }"
              aria-hidden="true"
            />
            <b>{{ entry.name }}</b>
            <code>{{ entry.color.toUpperCase() }}</code>
          </li>
        </ul>
        <p>{{ m('palette.note') }}</p>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.member-overview {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 28px;
}
.member-overview__main {
  flex: 999 1 640px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 36px;
}
.member-cards,
.member-songs {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.member-cards__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.member-cards h2,
.member-songs h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.member-cards__head a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
@media (hover: hover) {
  .member-cards__head a:hover {
    text-decoration: underline;
  }
}
.member-cards__head a:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.member-cards__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  column-gap: 20px;
}
.member-cards__empty {
  margin: 0;
  color: var(--text-muted);
}

.member-overview__aside {
  flex: 1 1 320px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.member-palette {
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}
.member-palette h2 {
  margin: 0 0 12px;
  font-size: 17px;
  line-height: 24px;
}
.member-palette ul {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.member-palette li {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.member-palette__swatch {
  height: 56px;
  border: 1px solid var(--border);
  border-radius: 12px;
}
.member-palette b {
  font-size: 13px;
  line-height: 18px;
}
.member-palette code {
  font-family: 'Noto Sans Mono', ui-monospace, monospace;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-muted);
}
.member-palette p {
  margin: 12px 0 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}

.member-overview__sk-count {
  display: inline-block;
  width: 40px;
  height: 18px;
  margin-left: 10px;
  vertical-align: -2px;
}
/* Stacked, the introduction comes first and the colors last. */
@media (max-width: 1050px) {
  .member-overview__aside {
    display: contents;
  }
  .member-profile {
    order: -1;
  }
  .member-profile,
  .member-palette,
  .member-overview__main {
    flex: 1 1 100%;
  }
}
</style>
