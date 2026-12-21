<script setup lang="ts">
import {
  ChevronDown,
  LoaderCircle,
  Search,
  SlidersVertical,
  X,
} from '@lucide/vue';

import type {
  CardSectionsResponse,
  CardsResponse,
  MembersResponse,
} from '~/utils/api-types';
import type { MessageKey } from '@holodori/og/messages';

import {
  type CardFilters,
  emptySkillFilter,
  type FilterKey,
  type MatchContext,
  matches,
  sortCards,
  statKeys,
} from '~/composables/useCardFilters';
import { tileSkills } from '~/utils/card-skills';
import { shapeKey, shapeOrder } from '~/utils/connect-shapes';
import {
  type SkillCore,
  skillCores,
  skillFacts,
  type SkillFilter,
  skillFilterActive,
  type SkillsPayload,
} from '~/utils/skill-facets';
import { gameIcons } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';

const { game, path, site, t } = useSite();
const preview = useShareText();
useShareMeta(({ counts }) => ({
  description: counts
    ? preview('cards.description', { cards: counts.cards })
    : null,
  // The newest cards (P1OgCards); the address changes with the data.
  image: {
    alt: t('cards.title'),
    image: { game: game.value, kind: 'cards', site: site.value },
  },
  title: t('cards.title'),
}));

const cardsQuery = computed(() => ({ game: game.value }));
const { filters, toggle, update } = useCardFilters();
// The tiles' sections (skill texts, connect effects, costumes) come with the
// cards. The search text of every locale (about half a megabyte) comes along
// only when the URL already searches, and is otherwise fetched on the first
// use of the search box.
// The skill templates (`skills`, close to a megabyte) likewise come along
// only when the URL already filters by skill, and otherwise on the first
// opening of the skill filter; the page keeps only what the filter reads of
// them (`skillCores`).
// The fields are fixed when the page opens: typing a keyword later must not
// refetch the list.
const fields = [
  'skillText,connect,costumes',
  ...(filters.value.q ? ['searchText'] : []),
  ...(skillFilterActive(filters.value.skill) ? ['skills'] : []),
].join(',');
const { data, error, pending, refresh } = useApi<
  CardSectionsResponse & {
    searchTextByCardId?: Record<string, string>;
    skills?: SkillsPayload;
  },
  Omit<CardSectionsResponse, 'assetRevision' | 'masterVersion'> & {
    searchText: null | Record<string, string>;
    skillCores: null | Record<string, SkillCore[]>;
  }
>(
  () => `cards-${game.value}`,
  '/cards',
  () => ({ ...cardsQuery.value, fields }),
  (value) => ({
    cards: value.cards,
    connectEffects: value.connectEffects,
    connectExtents: value.connectExtents,
    costumes: value.costumes,
    searchText: value.searchTextByCardId ?? null,
    skillCores: value.skills
      ? skillCores(value.cards, value.skills, value.costumes)
      : null,
    skillTexts: value.skillTexts,
  }),
);
const loading = useLoading(() => pending.value && !data.value);
const skeleton = computed(() => loading.view.value.skeleton || !data.value);
const failed = computed(
  () =>
    Boolean(error.value && !data.value) ||
    (loading.view.value.timedOut && pending.value && !data.value),
);
/** The filter chips, drawn disabled while the list loads (P1LoadingCards). */
const waitingChips = computed(() =>
  (
    [
      'filter.rarity',
      'filter.attr',
      'filter.spec',
      'filter.member',
      'filter.skill',
      'filter.connect',
    ] as const
  ).map((key) => t(key)),
);
const cardDisplay = useCardDisplay();
const loadedSearchText = ref<null | Record<string, string>>(null);
const searchTextFailed = ref(false);
let searchTextRequest: Promise<void> | undefined;
function loadSearchText() {
  if (data.value?.searchText || loadedSearchText.value) return;
  searchTextFailed.value = false;
  searchTextRequest ??= $fetch<Pick<CardsResponse, 'searchTextByCardId'>>(
    '/cards',
    {
      baseURL: apiBase(),
      query: { ...cardsQuery.value, fields: 'searchText' },
    },
  )
    .then((value) => {
      loadedSearchText.value = value.searchTextByCardId;
    })
    .catch(() => {
      searchTextFailed.value = true;
    })
    .finally(() => {
      searchTextRequest = undefined;
    });
}
const loadedSkillCores = ref<null | Record<string, SkillCore[]>>(null);
const skillsFailed = ref(false);
let skillsRequest: Promise<void> | undefined;
function loadSkills() {
  if (data.value?.skillCores || loadedSkillCores.value) return;
  skillsFailed.value = false;
  skillsRequest ??= $fetch<{ skills: SkillsPayload }>('/cards', {
    baseURL: apiBase(),
    query: { ...cardsQuery.value, fields: 'skills' },
  })
    .then((value) => {
      const current = data.value;
      if (current)
        loadedSkillCores.value = skillCores(
          current.cards,
          value.skills,
          current.costumes,
        );
    })
    .catch(() => {
      skillsFailed.value = true;
    })
    .finally(() => {
      skillsRequest = undefined;
    });
}
const { data: membersData } = useApi<MembersResponse>(
  () => `members-${game.value}`,
  '/members',
  cardsQuery,
);

const all = computed(() => data.value?.cards ?? []);
const searchText = computed(
  () => data.value?.searchText ?? loadedSearchText.value,
);
watch(game, () => {
  loadedSearchText.value = null;
  searchTextFailed.value = false;
  searchTextRequest = undefined;
  loadedSkillCores.value = null;
});
/** Skill facts by card id, once the skill templates are here. */
const facts = computed(() => {
  const cores = data.value?.skillCores ?? loadedSkillCores.value;
  return cores && data.value ? skillFacts(cores, data.value.skillTexts) : null;
});
/** The card's connect range, by `shapeKey`. */
function shapeOf(card: (typeof all.value)[number]) {
  const effect = card.skillTreeConnectEffectId
    ? data.value?.connectEffects[card.skillTreeConnectEffectId]
    : undefined;
  return effect?.[0] ? shapeKey(effect[0].extentGroupId) : undefined;
}
const context = computed<MatchContext>(() => ({
  facts: facts.value,
  searchText: searchText.value ?? {},
  shapeOf,
}));
/** Until the search text is here, the keyword does not filter yet. */
const effective = computed(() =>
  searchText.value ? filters.value : { ...filters.value, q: '' },
);
// Skill filters that arrive by client navigation need the templates too.
watch(
  () => skillFilterActive(filters.value.skill),
  (active) => {
    if (active) loadSkills();
  },
  { immediate: import.meta.client },
);
// A keyword that arrives by client navigation needs the search text too.
watch(
  () => filters.value.q,
  (q) => {
    if (q) loadSearchText();
  },
);

const shown = computed(() =>
  sortCards(
    all.value.filter((card) => matches(card, effective.value, context.value)),
    filters.value.sort,
    filters.value.dir,
  ),
);

// P1CardsBatchStates: draw 40 cards, then 40 more near the end.
const batches = useListBatches(
  () => shown.value,
  () => [filters.value, game.value],
  'cardList',
);
const sentinel = batches.setSentinel;

type Card = (typeof all.value)[number];
/** Cards that pass every filter but `skip`. */
const passing = (skip: FilterKey) =>
  all.value.filter((card) =>
    matches(card, effective.value, context.value, skip),
  );
/**
 * Cards per option of one filter, given every other filter: what selecting
 * that option would add. An option at 0 is disabled.
 */
function facet<T>(skip: FilterKey, values: (card: Card) => readonly T[]) {
  const counts = new Map<T, number>();
  for (const card of passing(skip))
    for (const value of values(card))
      counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}
const rarityTotals = computed(() => facet('rarity', (card) => [card.rarity]));
const attrTotals = computed(() =>
  facet('attr', (card) => [card.attributeType]),
);
const memberTotals = computed(() => facet('chr', (card) => [card.characterId]));
const specTotals = computed(() =>
  facet('spec', (card) => card.specializations),
);
const shapeTotals = computed(() =>
  facet('ext', (card) => {
    const shape = shapeOf(card);
    return shape ? [shape] : [];
  }),
);
/** Every value of a field among all cards: the options that exist. */
const present = <T,>(values: (card: Card) => readonly T[]) =>
  new Set(all.value.flatMap(values));
const rarities = computed(() =>
  [...present((card) => [card.rarity])].sort((a, b) => b - a),
);
const attributes = computed(() =>
  [...present((card) => [card.attributeType])].sort((a, b) => a - b),
);
const memberIds = computed(() => present((card) => [card.characterId]));
/** The connect ranges, in the filter's order, with a card's cells for each. */
const shapeOptions = computed(() => {
  const positions = new Map<string, { x: number; y: number }[]>();
  for (const effects of Object.values(data.value?.connectEffects ?? {})) {
    const id = effects[0]?.extentGroupId;
    if (id && !positions.has(shapeKey(id)))
      positions.set(shapeKey(id), data.value?.connectExtents[id] ?? []);
  }
  return [...present((card) => [shapeOf(card)].filter((v) => v !== undefined))]
    .sort(shapeOrder)
    .map((key) => ({
      count: shapeTotals.value.get(key) ?? 0,
      key,
      positions: positions.get(key) ?? [],
    }));
});
/** Cards that pass every filter but the skill filter, for its counts. */
const skillBase = computed(() => passing('skill'));
const allFacts = computed(() => facts.value);
const skillGroups = computed(() =>
  [...(membersData.value?.groups ?? [])]
    .sort((a, b) => a.order - b.order)
    .map((group) => ({ id: group.id, name: group.name })),
);
function updateSkill(patch: Partial<SkillFilter>) {
  update({ skill: { ...filters.value.skill, ...patch } });
}

// --- Search: 150 ms after typing stops, never while an IME is composing ---
const searchInput = ref(filters.value.q);
// The header's search button links here with #card-search: focus the box.
const route = useRoute();
const searchFieldEl = useTemplateRef<HTMLInputElement>('searchField');
watch(
  [() => route.hash, searchFieldEl],
  ([hash, field]) => {
    if (hash === '#card-search') field?.focus();
  },
  { flush: 'post', immediate: true },
);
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
/**
 * A keyword is typed but the search text is not here yet: the list is not
 * filtered by it, so the box says it is waiting, or that loading failed.
 */
const searchState = computed(() =>
  !searchInput.value.trim() || searchText.value
    ? 'ready'
    : searchTextFailed.value
      ? 'failed'
      : 'loading',
);
function clearSearch() {
  searchInput.value = '';
  clearTimeout(searchTimer);
  update({ q: '' });
}
onBeforeUnmount(() => clearTimeout(searchTimer));

// --- Members, grouped by their game groups ---
const members = computed(() => membersData.value?.members ?? []);
const memberById = computed(
  () => new Map(members.value.map((member) => [member.id, member])),
);
const memberQuery = ref('');
const memberSections = computed(() => {
  const withCards = members.value
    .filter((member) => memberIds.value.has(member.id))
    .sort((a, b) => a.order - b.order);
  const query = memberQuery.value.trim().toLowerCase();
  const visible = (id: string) => {
    const member = memberById.value.get(id);
    return (
      member !== undefined &&
      memberIds.value.has(id) &&
      (!query ||
        member.name.toLowerCase().includes(query) ||
        member.id.includes(query))
    );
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
    ids: withCards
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
const asset = useAssetUrl();
const avatar = (id: string) => {
  const member = memberById.value.get(id);
  const url = asset(member?.images?.icon);
  return url ? { backgroundImage: `url(${url})` } : undefined;
};

const anyFilter = computed(
  () =>
    filters.value.rarity.length +
      filters.value.attr.length +
      filters.value.spec.length +
      filters.value.chr.length +
      filters.value.ext.length >
      0 || skillFilterActive(filters.value.skill),
);
const noFilters = {
  attr: [],
  chr: [],
  ext: [],
  rarity: [],
  skill: emptySkillFilter(),
  spec: [],
};
function clearFilters() {
  update(noFilters);
}
function clearAll() {
  searchInput.value = '';
  update({ ...noFilters, q: '' });
}
const clear = (key: keyof CardFilters) => () => update({ [key]: [] });
/** The active conditions in words, for the empty state. */
const conditions = computed(() => {
  const { attr, chr, ext, q, rarity, skill, spec } = filters.value;
  const skillCount =
    skill.slot.length +
    skill.eff.length +
    skill.cond.length +
    skill.tgt.length +
    skill.skx.length +
    (skill.sq.trim() ? 1 : 0);
  return [
    ...(q ? [t('cards.query', { q })] : []),
    ...rarity.map((n) => t('filter.rarityOption', { n })),
    ...attr.map((type) => t(`attr.${type}` as MessageKey)),
    ...spec.map((key) => t('filter.specOption', { stat: t(`stat.${key}`) })),
    ...chr.map((id) => memberById.value.get(id)?.name ?? id),
    ...(skillCount ? [`${t('filter.skill')} ${skillCount}`] : []),
    ...(ext.length ? [`${t('filter.connect')} ${ext.length}`] : []),
  ].join(' · ');
});
</script>

<template>
  <ErrorState v-if="failed" @retry="loading.retry(refresh)" />
  <div v-else class="page-stack">
    <div>
      <nav class="breadcrumb" aria-label="breadcrumb">
        <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
        {{ t('cards.title') }}
      </nav>
      <h1 class="page-title">{{ t('cards.title') }}</h1>
    </div>
    <template v-if="skeleton">
      <div class="list-toolbar is-waiting" inert>
        <div class="list-search-row">
          <label class="list-search">
            <Search :size="20" aria-hidden="true" />
            <span class="hd-sr">{{ t('cards.searchLabel') }}</span>
            <input
              type="search"
              disabled
              :placeholder="t('cards.searchPlaceholder')"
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
            v-for="label in waitingChips"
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
              class="sk list-sk-sort"
              :class="{ 'is-hidden': !loading.view.value.skeleton }"
            />
          </span>
        </div>
      </div>
      <LoadingState :shown="loading.view.value.skeleton">
        <div class="card-grid">
          <CardTileSkeleton
            v-for="n in 8"
            :key="n"
            :sections="cardDisplay.shown.value"
          />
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
            <span class="hd-sr">{{ t('cards.searchLabel') }}</span>
            <input
              id="card-search"
              ref="searchField"
              v-model="searchInput"
              type="search"
              :placeholder="t('cards.searchPlaceholder')"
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
          <DisplayMenu />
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
        <p
          v-else-if="searchState === 'loading'"
          class="list-search-status"
          role="status"
        >
          {{ t('cards.searchLoading') }}
        </p>
        <div class="list-filters">
          <FilterMenu
            :label="t('filter.rarity')"
            :active="filters.rarity.length > 0"
            :matched="shown.length"
            :selected="filters.rarity.length"
            @clear="clear('rarity')()"
          >
            <template #value>
              <RarityStars
                v-if="filters.rarity.length === 1"
                :n="filters.rarity[0]!"
              />
              <template v-else>{{ filters.rarity.length }}</template>
            </template>
            <FilterOption
              v-for="n in rarities"
              :key="n"
              :checked="filters.rarity.includes(n)"
              :count="rarityTotals.get(n) ?? 0"
              :disabled="!rarityTotals.get(n)"
              @toggle="toggle('rarity', n)"
            >
              <RarityStars :n="n" :size="20" />
            </FilterOption>
          </FilterMenu>
          <FilterMenu
            :label="t('filter.attr')"
            :active="filters.attr.length > 0"
            :matched="shown.length"
            :selected="filters.attr.length"
            @clear="clear('attr')()"
          >
            <template #value>{{
              filters.attr.length === 1
                ? t(`attr.${filters.attr[0]}` as MessageKey)
                : filters.attr.length
            }}</template>
            <FilterOption
              v-for="type in attributes"
              :key="type"
              :checked="filters.attr.includes(type)"
              :count="attrTotals.get(type) ?? 0"
              :disabled="!attrTotals.get(type)"
              @toggle="toggle('attr', type)"
            >
              <img
                v-if="gameIcons.attribute(type)"
                :src="gameIcons.attribute(type)!"
                alt=""
                class="filter-icon"
              />{{ t(`attr.${type}` as MessageKey) }}
            </FilterOption>
          </FilterMenu>
          <FilterMenu
            :label="t('filter.spec')"
            :active="filters.spec.length > 0"
            :matched="shown.length"
            :selected="filters.spec.length"
            :hint="t('filter.specHint')"
            @clear="clear('spec')()"
          >
            <template #value>{{
              filters.spec.length === 1
                ? t(`stat.${filters.spec[0]!}`)
                : filters.spec.length
            }}</template>
            <FilterOption
              v-for="key in statKeys"
              :key="key"
              :checked="filters.spec.includes(key)"
              :count="specTotals.get(key) ?? 0"
              :disabled="!specTotals.get(key)"
              @toggle="toggle('spec', key)"
            >
              <StatIcon named :stat="key" class="filter-icon--mono" />{{
                t('filter.specOption', { stat: t(`stat.${key}`) })
              }}
            </FilterOption>
          </FilterMenu>
          <FilterMenu
            :label="t('filter.member')"
            :active="filters.chr.length > 0"
            :matched="shown.length"
            :selected="filters.chr.length"
            selected-members
            wide
            :hint="t('filter.groupHint')"
            @clear="clear('chr')()"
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
                <span class="hd-sr">{{ t('filter.memberSearch') }}</span>
                <input
                  v-model="memberQuery"
                  type="search"
                  :placeholder="t('filter.memberSearch')"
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
                  section.ids.every((id) => !memberTotals.get(id))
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
                  :count="memberTotals.get(id) ?? 0"
                  :disabled="!memberTotals.get(id)"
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
          <SkillFilter
            :cards="skillBase"
            :facts="facts"
            :all-facts="allFacts"
            :failed="skillsFailed"
            :filter="filters.skill"
            :groups="skillGroups"
            :matched="shown.length"
            @open="loadSkills"
            @retry="loadSkills"
            @update="updateSkill"
          />
          <ConnectFilter
            :matched="shown.length"
            :options="shapeOptions"
            :selected="filters.ext"
            @set="(ext) => update({ ext })"
            @toggle="(key) => toggle('ext', key)"
          />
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
              {{ t('cards.total', { total: all.length }) }}</span
            >
            <SortMenu
              :sort="filters.sort"
              :dir="filters.dir"
              @change="(sort, dir) => update({ dir, sort })"
            />
          </span>
        </div>
      </div>
      <div
        v-if="shown.length"
        :ref="(el) => (batches.grid.value = el as HTMLElement | null)"
        class="card-grid"
        :class="{ 'sk-rest': !batches.skeletonsOnScreen.value }"
        :aria-busy="batches.busy.value"
      >
        <!-- The first row loads at once, the first tile first: it is the
             page's largest picture on a phone. -->
        <CardTile
          v-for="(card, i) in batches.visible.value"
          :key="card.id"
          :card="card"
          :priority="i === 0 ? 'high' : i < 4 ? 'eager' : undefined"
          :skills="tileSkills(data, card)"
          name-tag="h2"
          compare
        />
        <CardTileSkeleton
          v-for="n in batches.skeletons.value"
          :key="`sk-${n}`"
          :ref="n === 1 ? sentinel : undefined"
          :sections="cardDisplay.shown.value"
          aria-hidden="true"
        />
        <span v-if="batches.hasMore.value" role="status" class="hd-sr">{{
          t('cards.batchLoaded', {
            n: batches.visible.value.length,
            total: shown.length,
          })
        }}</span>
      </div>
      <div v-else class="empty-state">
        <h2>{{ t('cards.empty') }}</h2>
        <p v-if="conditions">
          {{ t('cards.conditions', { list: conditions }) }}
        </p>
        <button
          type="button"
          class="hd-btn hd-btn--secondary empty-state__clear"
          @click="clearAll"
        >
          {{ t('cards.clearAll') }}
        </button>
      </div>
      <p v-if="batches.showEnd.value" role="status" class="list-batch-end">
        {{ t('cards.batchAll', { total: shown.length }) }}
      </p>
      <CompareTray :cards="all" :avatar="(card) => avatar(card.characterId)" />
    </template>
  </div>
</template>
