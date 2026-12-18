<script setup lang="ts">
import type { SiteSearchResults } from '~/composables/useSiteSearch';

import { defaultMusicDisplay } from '~/composables/useMusicDisplay';
import { useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';

/**
 * The search results (P1Search, P2Search): every member, card and song the
 * text finds, by relevance; categories with nothing found are left out. The
 * search runs in the browser, so the server renders only the heading; the
 * text is never sent to a server.
 */
const { game, path } = useSite();
const s = useSearchText();
const route = useRoute();
const asset = useAssetUrl();
const { find } = useSiteSearch();
const lang = computed(() => gameLanguageTags[game.value]);

const query = computed(() =>
  typeof route.query.q === 'string' ? route.query.q.trim() : '',
);
if (!query.value) await navigateTo(path('/'), { replace: true });

const title = computed(() => s('results.title', { q: query.value }));
// The search runs in the browser, so the preview has no counts to tell.
useShareMeta(() => ({
  noindex: true,
  title: title.value,
  url: `${route.path}?q=${encodeURIComponent(query.value)}`,
}));

const found = ref<null | SiteSearchResults>(null);
const failed = ref(false);
async function search() {
  const typed = query.value;
  if (!typed) return;
  failed.value = false;
  found.value = null;
  try {
    const results = await find(typed);
    if (typed === query.value) found.value = results;
  } catch {
    if (typed === query.value) failed.value = true;
  }
}
onMounted(() => {
  void search();
  watch([query, game], () => void search());
});
const loading = useLoading(() => found.value === null && !failed.value);
const timedOut = computed(
  () => loading.view.value.timedOut && found.value === null,
);
/** The search data failed or never came (P2SearchStates 2). */
const unavailable = computed(() => failed.value || timedOut.value);
/** The results once the skeleton, if it showed, has had its time. */
const shown = computed(() =>
  loading.view.value.skeleton ? null : found.value,
);
const empty = computed(
  () =>
    shown.value !== null &&
    shown.value.members.length === 0 &&
    shown.value.cards.length === 0 &&
    shown.value.songs.length === 0,
);
/** "成員 1 · 卡片 3 · 歌曲 3", without the categories that found nothing. */
const counts = computed(() => {
  const results = found.value;
  if (!results) return '';
  return (
    [
      ['count.members', results.members.length],
      ['count.cards', results.cards.length],
      ['count.songs', results.songs.length],
    ] as const
  )
    .filter(([, n]) => n > 0)
    .map(([key, n]) => s(key, { n }))
    .join(' · ');
});
// Songs show as on the music list with its default display (P2Search 5);
// the list's own display settings stay on the list.
const songDisplay = defaultMusicDisplay();
const now = useState('search-now', () => Date.now());
onMounted(() => (now.value = Date.now()));
const lists = computed(() => [
  { label: s('none.members'), to: path('/members') },
  { label: s('none.cards'), to: path('/cards') },
  { label: s('none.music'), to: path('/music') },
]);
</script>

<template>
  <div class="page-stack page-stack--sections search-page">
    <div class="search-page__head">
      <h1>{{ title }}</h1>
      <span
        v-if="found && !loading.view.value.skeleton && counts"
        class="search-page__counts"
        role="status"
        >{{ counts }}</span
      >
      <span
        v-else-if="!unavailable && !empty"
        class="sk search-page__sk-counts"
        :class="{ 'is-hidden': !loading.view.value.skeleton }"
        aria-hidden="true"
      />
    </div>

    <section v-if="unavailable" class="search-none">
      <PartError
        :title="s('failed')"
        :hint="s('failedHint')"
        @retry="loading.retry(search)"
      />
    </section>

    <LoadingState
      v-else-if="loading.view.value.skeleton || !found"
      :shown="loading.view.value.skeleton"
    >
      <section class="search-page__section">
        <h2>{{ s('group.members') }}</h2>
        <ul class="search-members">
          <li>
            <div class="search-member">
              <span class="sk search-member__icon" />
              <span class="search-member__text">
                <span
                  class="sk"
                  style="width: 40%; height: 16px; margin: 4px 0"
                />
                <span
                  class="sk"
                  style="width: 25%; height: 12px; margin: 4px 0 3px"
                />
              </span>
            </div>
          </li>
        </ul>
      </section>
      <section class="search-page__section">
        <h2>{{ s('group.cards') }}</h2>
        <div class="card-grid">
          <CardTileSkeleton v-for="n in 3" :key="n" />
        </div>
      </section>
      <section class="search-page__section">
        <h2>{{ s('group.songs') }}</h2>
        <div class="search-songs">
          <MusicTileSkeleton v-for="n in 3" :key="n" :display="songDisplay" />
        </div>
      </section>
    </LoadingState>

    <section
      v-if="shown && shown.members.length > 0"
      class="search-page__section"
    >
      <h2>{{ s('group.members') }}</h2>
      <ul class="search-members">
        <li v-for="member in shown.members" :key="member.id">
          <NuxtLink
            :to="path(`/members/${encodeURIComponent(member.id)}`)"
            class="search-member"
          >
            <span
              class="search-member__icon"
              :style="
                member.icon
                  ? { backgroundImage: `url(${asset(member.icon)})` }
                  : undefined
              "
              aria-hidden="true"
            />
            <span class="search-member__text">
              <b :lang="lang">{{ member.name }}</b>
              <span v-if="member.group" :lang="lang">{{ member.group }}</span>
            </span>
            <span class="search-member__go">
              {{ s('member.page') }}
              <LinkArrow />
            </span>
          </NuxtLink>
        </li>
      </ul>
    </section>

    <section
      v-if="shown && shown.cards.length > 0"
      class="search-page__section"
    >
      <div class="search-page__row">
        <h2>{{ s('results.cards', { n: shown.cards.length }) }}</h2>
        <NuxtLink
          :to="{ path: path('/cards'), query: { q: query } }"
          class="search-page__filter"
        >
          {{ s('filter') }}
          <LinkArrow />
        </NuxtLink>
      </div>
      <div class="card-grid">
        <CardTile v-for="card in shown.cards" :key="card.id" :card="card" />
      </div>
    </section>

    <section
      v-if="shown && shown.songs.length > 0"
      class="search-page__section"
    >
      <div class="search-page__row">
        <h2>{{ s('results.songs', { n: shown.songs.length }) }}</h2>
        <NuxtLink
          :to="{ path: path('/music'), query: { q: query } }"
          class="search-page__filter search-page__filter--songs"
        >
          {{ s('filterSongs') }}
          <LinkArrow />
        </NuxtLink>
      </div>
      <div class="search-songs">
        <MusicTile
          v-for="song in shown.songs"
          :key="song.id"
          :song="song"
          :display="songDisplay"
          :members="shown.singers"
          :now="now"
        />
      </div>
    </section>

    <section v-if="empty" class="search-none" role="status">
      <b :lang="lang">{{ s('none.title', { q: query }) }}</b>
      <p>{{ s('none.page') }}</p>
      <div class="search-none__links">
        <NuxtLink
          v-for="item in lists"
          :key="item.to"
          :to="item.to"
          class="search-none__link"
          >{{ item.label }}<LinkArrow
        /></NuxtLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.search-page__head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.search-page__head h1 {
  margin: 0;
  font-size: 28px;
  line-height: 36px;
  overflow-wrap: anywhere;
}
.search-page__sk-counts {
  width: 120px;
  height: 12px;
  margin: 6px 0;
}
.search-page__counts {
  font-size: 14px;
  color: var(--text-muted);
}
.search-page__section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.search-page__section h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.search-page__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
}
.search-page__filter {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 24px;
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
.search-members {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 520px));
  gap: 12px 20px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.search-member {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  text-decoration: none;
  color: var(--text);
}
.search-member__icon {
  flex: none;
  width: 56px;
  height: 56px;
  border-radius: 999px;
  background: var(--decor-brand) center / cover no-repeat;
}
.search-member__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  font-size: 13px;
  color: var(--text-muted);
}
.search-member__text b {
  font-size: 17px;
  line-height: 24px;
  color: var(--text);
}
.search-member__go {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-brand);
}
/* The music list's grid (P2Search 5): 220px columns, two on phones. */
.search-songs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 28px 20px;
  align-items: stretch;
}
@media (max-width: 640px) {
  .search-songs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px 12px;
  }
  .search-songs :deep(.music-cells__cell) {
    min-width: 22px;
  }
}
/* No results, or the search data failed (P2SearchStates 2). */
.search-none {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 720px;
  padding: 40px 16px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  text-align: center;
  font-size: 14px;
  color: var(--text-muted);
}
.search-none:has(.part-error) {
  padding: 20px 16px;
}
.search-none b {
  font-size: 16px;
  color: var(--text);
  overflow-wrap: anywhere;
}
.search-none p {
  margin: 0;
  overflow-wrap: anywhere;
}
.search-none__links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 6px;
}
.search-none__link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--border-control);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text-brand);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
@media (hover: hover) {
  .search-none__link:hover {
    background: var(--surface-raised);
  }
}
.search-none__link:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
</style>
