<script setup lang="ts">
import {
  ChevronDown,
  LoaderCircle,
  Search,
  SlidersVertical,
  X,
} from '@lucide/vue';

import type { MusicTileMember } from '~/components/MusicTile.vue';
import type { MembersResponse } from '~/utils/api-types';

import { useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';
import {
  difficulties,
  type Difficulty,
  isReleased,
  type MusicItem,
} from '~/utils/music';
import {
  bpmBounds,
  categoryKeys,
  chartKeysOf,
  countBy,
  emptyMusicFilters,
  isEfficiencySort,
  levelBounds,
  levelFilterActive,
  levelHistogram,
  matchesMusic,
  type MusicFilterKey,
  type MusicFilters,
  musicSearchText,
  mvKey,
  mvKeys,
  obtainKeys,
  singerTypeKeys,
  sortMusic,
  streamKey,
  streamKeys,
} from '~/utils/music-list';

/**
 * The music list (P2Music): search, filters, sort and the 顯示 panel over
 * the released songs as cards. Songs that have not opened yet stay off the
 * list (their pages still exist).
 */
const { game, path, site, t } = useSite();
const list = useMusicListText();
const text = useMusicText();

interface MusicResponse {
  music: MusicItem[];
}
const query = computed(() => ({ game: game.value }));
const { data, error, pending, refresh } = useApi<MusicResponse, MusicItem[]>(
  () => `music-${game.value}`,
  '/music',
  query,
  (value) => value.music,
);
const { data: membersData } = useApi<MembersResponse>(
  () => `members-${game.value}`,
  '/members',
  query,
);
const loading = useLoading(() => pending.value && !data.value);
const skeleton = computed(() => loading.view.value.skeleton || !data.value);
const failed = computed(
  () =>
    Boolean(error.value && !data.value) ||
    (loading.view.value.timedOut && pending.value && !data.value),
);
const musicDisplay = useMusicDisplay();
const display = musicDisplay.display;

const { filters, toggle, update } = useMusicFilters();
// Read once per render pass; NEW and release only need the minute.
const now = useState('music-now', () => Date.now());
onMounted(() => (now.value = Date.now()));
const released = computed(() =>
  (data.value ?? []).filter((song) => isReleased(song, now.value)),
);

// The preview image (P2OgMusic) is named after the newest song, so it
// changes when a song opens between data updates.
const newestId = computed(() => newestMusic(released.value, 1).songs[0]?.id);
useShareMeta(() => ({
  description: released.value.length
    ? list('description', { n: released.value.length })
    : null,
  ...(newestId.value && {
    image: {
      alt: list('title'),
      image: {
        game: game.value,
        kind: 'music',
        latest: newestId.value,
        site: site.value,
      },
    },
  }),
  title: list('title'),
}));

// --- Members: names and icons for the cards, groups for the singer filter ---
const members = computed(() => membersData.value?.members ?? []);
const memberById = computed(
  () => new Map(members.value.map((member) => [member.id, member])),
);
const asset = useAssetUrl();
const tileMembers = computed(
  () =>
    new Map<string, MusicTileMember>(
      members.value.map((member) => [
        member.id,
        {
          color: member.color1 ? `#${member.color1}` : undefined,
          icon: member.images?.icon ?? null,
          name: member.name,
        },
      ]),
    ),
);
const memberNames = (id: string) => {
  const member = memberById.value.get(id);
  return member
    ? [member.name, member.shortName ?? '', ...(member.aliases ?? [])]
    : [];
};

// --- Search: the current game language at once, every language on first use ---
const otherVersions = ref<null | MusicItem[][]>(null);
const searchFailed = ref(false);
let searchRequest: Promise<void> | undefined;
const otherGames = computed(() =>
  (['jpn', 'eng', 'cht'] as const).filter((locale) => locale !== game.value),
);
function loadSearchText() {
  if (otherVersions.value || searchRequest) return;
  searchFailed.value = false;
  searchRequest = Promise.all(
    otherGames.value.map((locale) =>
      $fetch<MusicResponse>('/music', {
        baseURL: apiBase(),
        query: { game: locale },
      }).then((value) => value.music),
    ),
  )
    .then((versions) => {
      otherVersions.value = versions;
    })
    .catch(() => {
      searchFailed.value = true;
    })
    .finally(() => {
      searchRequest = undefined;
    });
}
watch(game, () => {
  otherVersions.value = null;
  searchFailed.value = false;
});
const searchText = computed(() =>
  musicSearchText(
    [released.value, ...(otherVersions.value ?? [])],
    memberNames,
  ),
);
watch(
  () => filters.value.q,
  (q) => {
    if (q && import.meta.client) loadSearchText();
  },
  { immediate: true },
);
const searchInput = ref(filters.value.q);
watch(
  () => filters.value.q,
  (q) => {
    if (q !== searchInput.value) searchInput.value = q;
  },
);
let composing = false;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSearch() {
  if (composing) return;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => update({ q: searchInput.value }), 150);
}
function onCompositionEnd() {
  composing = false;
  scheduleSearch();
}
function clearSearch() {
  searchInput.value = '';
  clearTimeout(searchTimer);
  update({ q: '' });
}
onBeforeUnmount(() => clearTimeout(searchTimer));
/** The other languages are still loading: the list searches what it has. */
const searchState = computed(() =>
  !searchInput.value.trim() || otherVersions.value
    ? 'ready'
    : searchFailed.value
      ? 'failed'
      : 'loading',
);

// --- Filtering and counts ---
const context = computed(() => ({ searchText: searchText.value }));
const passing = (skip: MusicFilterKey) =>
  released.value.filter((song) =>
    matchesMusic(song, filters.value, context.value, skip),
  );
const collator = computed(
  () => new Intl.Collator(gameLanguageTags[game.value], { numeric: true }),
);
/**
 * A level or BPM range while its slider is dragged: the menu's footer
 * counts the songs it would keep before the range is set.
 */
const dragged = ref<null | Partial<Pick<MusicFilters, 'bpm' | 'lv'>>>(null);
const draggedMatched = computed(() => {
  const patch = dragged.value;
  if (!patch) return null;
  const next = { ...filters.value, ...patch };
  return released.value.filter((song) =>
    matchesMusic(song, next, context.value),
  ).length;
});
const shown = computed(() =>
  sortMusic(
    released.value.filter((song) =>
      matchesMusic(song, filters.value, context.value),
    ),
    filters.value,
    collator.value,
  ),
);
// P2MusicBatchStates: draw 40 songs, then 40 more near the end.
const batches = useListBatches(
  () => shown.value,
  () => [filters.value, game.value],
  'musicList',
);
const sentinel = batches.setSentinel;
const catCounts = computed(() =>
  countBy(passing('cat'), (song) => [song.category]),
);
const singerTypeCounts = computed(() =>
  countBy(passing('singer'), (song) => [song.singerType]),
);
const obtainCounts = computed(() =>
  countBy(passing('obtain'), (song) => [song.obtain]),
);
const chartCounts = computed(() => countBy(passing('chart'), chartKeysOf));
const mvCounts = computed(() => countBy(passing('mv'), mvKey));
const streamCounts = computed(() =>
  countBy(passing('stream'), (song) => [streamKey(song)]),
);
const memberCounts = computed(() =>
  countBy(passing('chr'), (song) => song.characterIds),
);
const levelBase = computed(() => passing('lv'));
const levels = computed(() => levelBounds(released.value));
const histograms = computed(
  () =>
    Object.fromEntries(
      difficulties.map((key) => [key, levelHistogram(levelBase.value, key)]),
    ) as Record<Difficulty, Map<number, number>>,
);
const rangeCounts = computed(() =>
  Object.fromEntries(
    difficulties.flatMap((key) => {
      const range = filters.value.lv[key];
      if (!range) return [];
      return [
        [
          key,
          levelBase.value.filter((song) => {
            const level = song.difficulties[key].level;
            return level >= range[0] && level <= range[1];
          }).length,
        ],
      ];
    }),
  ),
);
const bpmRange = computed(() => bpmBounds(released.value));
const bpmBins = computed(() =>
  countBy(passing('bpm'), (song) =>
    song.bpm ? [Math.floor(Math.round(song.bpm.main) / 10) * 10] : [],
  ),
);

// --- The singer filter: playable members by group ---
const memberQuery = ref('');
const memberSections = computed(() => {
  const playable = members.value.filter((member) => member.isPlayable);
  const query = memberQuery.value.trim().toLowerCase();
  const visible = (id: string) => {
    const member = memberById.value.get(id);
    if (!member?.isPlayable) return false;
    if (!query) return true;
    return memberNames(id).some((name) => name.toLowerCase().includes(query));
  };
  const grouped = new Set<string>();
  const sections = [...(membersData.value?.groups ?? [])]
    .sort((a, b) => a.order - b.order)
    .map((group) => {
      for (const id of group.characterIds) grouped.add(id);
      return {
        id: group.id,
        ids: group.characterIds.filter(visible),
        name: group.name,
      };
    });
  sections.push({
    id: 'others',
    ids: playable
      .sort((a, b) => a.order - b.order)
      .map((member) => member.id)
      .filter((id) => !grouped.has(id) && visible(id)),
    name: t('filter.others'),
  });
  return sections.filter((section) => section.ids.length);
});
function groupState(ids: string[]) {
  const selected = ids.filter((id) => filters.value.chr.includes(id)).length;
  return selected === 0 ? 'none' : selected === ids.length ? 'all' : 'some';
}
function toggleGroup(ids: string[]) {
  const set = new Set(filters.value.chr);
  if (groupState(ids) === 'all') for (const id of ids) set.delete(id);
  else for (const id of ids) set.add(id);
  update({ chr: [...set] });
}
const avatar = (id: string) => {
  const member = memberById.value.get(id);
  const url = asset(member?.images?.icon);
  return url ? { backgroundImage: `url(${url})` } : undefined;
};

// --- Chips, clearing and the empty state ---
const filterChips = computed(() => [
  list('filter.singer'),
  list('filter.level'),
  list('filter.cat'),
  list('filter.singerType'),
  list('filter.obtain'),
  list('filter.chart'),
  list('filter.mv'),
  list('filter.stream'),
]);
const anyFilter = computed(() => {
  const f = filters.value;
  return (
    f.chr.length +
      f.cat.length +
      f.singer.length +
      f.obtain.length +
      f.chart.length +
      f.mv.length +
      f.stream.length >
      0 ||
    f.bpm !== null ||
    levelFilterActive(f.lv)
  );
});
const noFilters = () => {
  const empty = emptyMusicFilters();
  return {
    bpm: empty.bpm,
    cat: empty.cat,
    chart: empty.chart,
    chr: empty.chr,
    lv: empty.lv,
    mv: empty.mv,
    obtain: empty.obtain,
    singer: empty.singer,
    stream: empty.stream,
  };
};
function clearFilters() {
  update(noFilters());
}
function clearAll() {
  searchInput.value = '';
  update({ ...noFilters(), q: '' });
}
const sortValue = computed(() =>
  isEfficiencySort(filters.value.sort)
    ? { difficulty: filters.value.diff, key: filters.value.sort }
    : null,
);
</script>

<template>
  <ErrorState v-if="failed" @retry="loading.retry(refresh)" />
  <div v-else class="page-stack">
    <div>
      <nav class="breadcrumb" aria-label="breadcrumb">
        <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
        {{ list('title') }}
      </nav>
      <h1 class="page-title">{{ list('title') }}</h1>
    </div>
    <template v-if="skeleton">
      <div class="list-toolbar is-waiting" inert>
        <div class="list-search-row">
          <label class="list-search">
            <Search :size="20" aria-hidden="true" />
            <span class="hd-sr">{{ list('searchLabel') }}</span>
            <input
              type="search"
              disabled
              :placeholder="list('searchPlaceholder')"
            />
          </label>
          <button type="button" class="display-button" disabled>
            <SlidersVertical :size="18" aria-hidden="true" />{{
              t('display.button')
            }}
          </button>
        </div>
        <div class="list-filters">
          <button
            v-for="label in filterChips"
            :key="label"
            type="button"
            class="filter-chip"
            disabled
          >
            {{ label }}<ChevronDown :size="15" aria-hidden="true" />
          </button>
          <span class="list-tools">
            <span
              class="sk list-sk-count"
              :class="{ 'is-hidden': !loading.view.value.skeleton }"
            />
            <span
              class="sk music-tools__sort"
              :class="{ 'is-hidden': !loading.view.value.skeleton }"
            />
          </span>
        </div>
      </div>
      <LoadingState :shown="loading.view.value.skeleton">
        <div class="music-grid">
          <MusicTileSkeleton v-for="n in 10" :key="n" :display="display" />
        </div>
      </LoadingState>
    </template>
    <template v-else-if="data">
      <div class="list-toolbar">
        <div class="list-search-row">
          <label class="list-search">
            <LoaderCircle
              v-if="searchState === 'loading'"
              :size="20"
              aria-hidden="true"
              class="list-search__spinner"
            />
            <Search v-else :size="20" aria-hidden="true" />
            <span class="hd-sr">{{ list('searchLabel') }}</span>
            <input
              id="music-search"
              v-model="searchInput"
              type="search"
              :placeholder="list('searchPlaceholder')"
              @focus="loadSearchText"
              @input="scheduleSearch"
              @compositionstart="composing = true"
              @compositionend="onCompositionEnd"
              @keydown.esc="clearSearch"
            />
            <button
              v-if="searchInput"
              type="button"
              class="icon-button"
              :aria-label="t('search.clear')"
              @click="clearSearch"
            >
              <X :size="18" aria-hidden="true" />
            </button>
          </label>
          <MusicDisplayMenu />
        </div>
        <p
          v-if="searchState === 'failed'"
          class="list-search-status"
          role="alert"
        >
          {{ t('cards.searchLoadError') }}
          <button type="button" class="link-button" @click="loadSearchText">
            {{ t('error.retry') }}
          </button>
        </p>
        <div class="list-filters">
          <FilterMenu
            :label="list('filter.singer')"
            :active="filters.chr.length > 0"
            :matched="shown.length"
            :matched-text="list('filter.matched')"
            :selected="filters.chr.length"
            selected-members
            wide
            :hint="t('filter.groupHint')"
            @clear="update({ chr: [] })"
          >
            <template #prefix>
              <span v-if="filters.chr.length" class="avatar-stack">
                <span
                  v-for="id in filters.chr.slice(0, 3)"
                  :key="id"
                  class="avatar"
                  :style="avatar(id)"
                  aria-hidden="true"
                />
              </span>
            </template>
            <template #value>{{ filters.chr.length }}</template>
            <template #top>
              <div v-if="filters.chr.length" class="member-chips">
                <button
                  v-for="id in filters.chr"
                  :key="id"
                  type="button"
                  class="member-chip"
                  :aria-label="
                    t('filter.remove', { name: memberById.get(id)?.name ?? id })
                  "
                  @click="toggle('chr', id)"
                >
                  <span class="avatar" :style="avatar(id)" aria-hidden="true" />
                  <span :lang="gameLanguageTags[game]">{{
                    memberById.get(id)?.name
                  }}</span>
                  <X :size="14" aria-hidden="true" />
                </button>
              </div>
              <label class="popover-search">
                <Search :size="16" aria-hidden="true" />
                <span class="hd-sr">{{ list('filter.memberSearch') }}</span>
                <input
                  v-model="memberQuery"
                  type="search"
                  :placeholder="list('filter.memberSearch')"
                />
              </label>
            </template>
            <div
              v-for="section in memberSections"
              :key="section.id"
              class="filter-section"
            >
              <FilterOption
                class="filter-group"
                :checked="groupState(section.ids) === 'all'"
                :indeterminate="groupState(section.ids) === 'some'"
                :disabled="
                  groupState(section.ids) === 'none' &&
                  section.ids.every((id) => !memberCounts.get(id))
                "
                @toggle="toggleGroup(section.ids)"
              >
                <span :lang="gameLanguageTags[game]">{{ section.name }}</span>
                <span class="filter-group__hint">{{
                  t('filter.wholeGroup')
                }}</span>
              </FilterOption>
              <div class="filter-grid">
                <FilterOption
                  v-for="id in section.ids"
                  :key="`${section.id}-${id}`"
                  bare
                  :checked="filters.chr.includes(id)"
                  :count="memberCounts.get(id) ?? 0"
                  :disabled="!memberCounts.get(id)"
                  @toggle="toggle('chr', id)"
                >
                  <span class="avatar" :style="avatar(id)" aria-hidden="true" />
                  <span
                    class="filter-option__name"
                    :lang="gameLanguageTags[game]"
                    >{{ memberById.get(id)?.name }}</span
                  >
                </FilterOption>
              </div>
            </div>
          </FilterMenu>
          <MusicLevelFilter
            :bounds="levels"
            :histograms="histograms"
            :matched="draggedMatched ?? shown.length"
            :range-counts="rangeCounts"
            :value="filters.lv"
            @change="(lv) => update({ lv })"
            @preview="(lv) => (dragged = lv && { lv })"
          />
          <FilterMenu
            :label="list('filter.cat')"
            :active="filters.cat.length > 0"
            :matched="shown.length"
            :matched-text="list('filter.matched')"
            :selected="filters.cat.length"
            @clear="update({ cat: [] })"
          >
            <template #value>{{
              filters.cat.length === 1
                ? text(`category.${filters.cat[0]!}`)
                : filters.cat.length
            }}</template>
            <FilterOption
              v-for="key in categoryKeys"
              :key="key"
              bare
              :checked="filters.cat.includes(key)"
              :count="catCounts.get(key) ?? 0"
              :disabled="!catCounts.get(key)"
              @toggle="toggle('cat', key)"
            >
              {{ text(`category.${key}`) }}
            </FilterOption>
          </FilterMenu>
          <FilterMenu
            :label="list('filter.singerType')"
            :active="filters.singer.length > 0"
            :matched="shown.length"
            :matched-text="list('filter.matched')"
            :selected="filters.singer.length"
            @clear="update({ singer: [] })"
          >
            <template #value>{{
              filters.singer.length === 1
                ? text(`singerType.${filters.singer[0]!}`)
                : filters.singer.length
            }}</template>
            <FilterOption
              v-for="key in singerTypeKeys"
              :key="key"
              bare
              :checked="filters.singer.includes(key)"
              :count="singerTypeCounts.get(key) ?? 0"
              :disabled="!singerTypeCounts.get(key)"
              @toggle="toggle('singer', key)"
            >
              {{ text(`singerType.${key}`) }}
            </FilterOption>
          </FilterMenu>
          <FilterMenu
            :label="list('filter.obtain')"
            :active="filters.obtain.length > 0"
            :matched="shown.length"
            :matched-text="list('filter.matched')"
            :selected="filters.obtain.length"
            @clear="update({ obtain: [] })"
          >
            <template #value>{{
              filters.obtain.length === 1
                ? text(`obtain.${filters.obtain[0]!}`)
                : filters.obtain.length
            }}</template>
            <FilterOption
              v-for="key in obtainKeys"
              :key="key"
              bare
              :checked="filters.obtain.includes(key)"
              :count="obtainCounts.get(key) ?? 0"
              :disabled="!obtainCounts.get(key)"
              @toggle="toggle('obtain', key)"
            >
              {{ text(`obtain.${key}`) }}
            </FilterOption>
          </FilterMenu>
          <MusicChartFilter
            :bins="bpmBins"
            :bounds="bpmRange"
            :chart="filters.chart"
            :counts="chartCounts"
            :matched="draggedMatched ?? shown.length"
            :value="filters.bpm"
            @bpm="(bpm) => update({ bpm })"
            @preview="(bpm) => (dragged = bpm && { bpm: bpm.range })"
            @clear="update({ bpm: null, chart: [] })"
            @toggle="(key) => toggle('chart', key)"
          />
          <FilterMenu
            :label="list('filter.mv')"
            :active="filters.mv.length > 0"
            :matched="shown.length"
            :matched-text="list('filter.matched')"
            :selected="filters.mv.length"
            @clear="update({ mv: [] })"
          >
            <template #value>{{
              filters.mv.length === 1
                ? list(`filter.mv.${filters.mv[0]!}`)
                : filters.mv.length
            }}</template>
            <FilterOption
              v-for="key in mvKeys"
              :key="key"
              bare
              :checked="filters.mv.includes(key)"
              :count="mvCounts.get(key) ?? 0"
              :disabled="!mvCounts.get(key)"
              @toggle="toggle('mv', key)"
            >
              {{ list(`filter.mv.${key}`) }}
            </FilterOption>
          </FilterMenu>
          <FilterMenu
            :label="list('filter.stream')"
            :active="filters.stream.length > 0"
            :matched="shown.length"
            :matched-text="list('filter.matched')"
            :selected="filters.stream.length"
            @clear="update({ stream: [] })"
          >
            <template #value>{{
              filters.stream.length === 1
                ? text(`streaming.${filters.stream[0]!}`)
                : filters.stream.length
            }}</template>
            <FilterOption
              v-for="key in streamKeys"
              :key="key"
              bare
              :checked="filters.stream.includes(key)"
              :count="streamCounts.get(key) ?? 0"
              :disabled="!streamCounts.get(key)"
              @toggle="toggle('stream', key)"
            >
              {{ text(`streaming.${key}`) }}
            </FilterOption>
          </FilterMenu>
          <button
            v-if="anyFilter"
            type="button"
            class="link-button"
            @click="clearFilters"
          >
            {{ t('filter.clearAll') }}
          </button>
          <span class="list-tools">
            <span class="list-count" aria-live="polite"
              ><b>{{ shown.length }}</b>
              {{ list('countOf', { total: released.length }) }}</span
            >
            <MusicSortMenu
              :sort="filters.sort"
              :dir="filters.dir"
              :diff="filters.diff"
              @change="(sort, dir, diff) => update({ diff, dir, sort })"
            />
          </span>
        </div>
      </div>
      <div
        v-if="shown.length"
        :ref="(el) => (batches.grid.value = el as HTMLElement | null)"
        class="music-grid"
        :class="{ 'sk-rest': !batches.skeletonsOnScreen.value }"
        :aria-busy="batches.busy.value"
      >
        <!-- The first row loads its jackets at once, the first one first:
             it is the page's largest picture. -->
        <MusicTile
          v-for="(song, i) in batches.visible.value"
          :key="song.id"
          :priority="i === 0 ? 'high' : i < 5 ? 'eager' : undefined"
          :song="song"
          :display="display"
          :members="tileMembers"
          :now="now"
          :sort-value="sortValue"
        />
        <MusicTileSkeleton
          v-for="n in batches.skeletons.value"
          :key="`sk-${n}`"
          :ref="n === 1 ? sentinel : undefined"
          :display="display"
          aria-hidden="true"
        />
        <span v-if="batches.hasMore.value" role="status" class="hd-sr">{{
          list('batch.loaded', {
            n: batches.visible.value.length,
            total: shown.length,
          })
        }}</span>
      </div>
      <div v-else class="empty-state">
        <h2>{{ list('empty') }}</h2>
        <p>{{ list('emptyHint') }}</p>
        <button
          type="button"
          class="hd-btn hd-btn--secondary empty-state__clear"
          @click="clearAll"
        >
          {{ list('clearAll') }}
        </button>
      </div>
      <p v-if="batches.showEnd.value" role="status" class="list-batch-end">
        {{ list('batch.all', { total: shown.length }) }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.music-tools__sort {
  width: 220px;
  height: 40px;
  border-radius: 10px;
}
/* P2Music: as many 220px columns as fit (five at 1440), two on phones. */
.music-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 28px 20px;
  align-items: stretch;
}
@media (max-width: 640px) {
  .music-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px 12px;
  }
  .music-grid :deep(.music-cells__cell) {
    min-width: 22px;
  }
}
</style>
