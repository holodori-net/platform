<script setup lang="ts">
import type { CardDetailGrowthData } from '@holodori/game-data/model/cards/detail';

import { Check, Copy, Plus, X } from '@lucide/vue';

import type {
  CardItem,
  CardSectionsResponse,
  MembersResponse,
} from '~/utils/api-types';
import type { MessageKey } from '@holodori/og/messages';

import { tileSkills } from '~/utils/card-skills';
import {
  clampGrowth,
  type CompareGrowth,
  compareStats,
  differs,
  levelText,
  MAX_BLOOM,
  maxLevel,
  parseCompareIds,
  parseCompareNumbers,
  statCells,
} from '~/utils/compare';
import { gameIcons, useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';
import { shareCompareShown } from '@holodori/og/share-image';
import { shareNameList } from '@holodori/og/share-messages';

/**
 * P1Compare: the cards of `?ids=` side by side, each at its own level and
 * bloom stage (`?lv=` and `?bloom=`, one per card in the order of `ids`).
 * The state lives in the URL, so a copied link shows the same comparison;
 * the session's compare list follows the ids, so the tray on the card list
 * agrees with this page.
 */
const { game, path, site, t } = useSite();

const route = useRoute();
const router = useRouter();
/** The cards the page shows: the link's, less those taken out. */
const ids = computed(() => state.ids);

// The whole list is fetched (it is the cached response the card list uses),
// but the page keeps only the cards the link names when it opens.
const opened = parseCompareIds(route.query.ids);
const { data, error, pending, refresh } = useApi<
  CardSectionsResponse,
  Omit<CardSectionsResponse, 'assetRevision' | 'masterVersion'>
>(
  () => `compare-${game.value}-${opened.join(',')}`,
  '/cards',
  () => ({ fields: 'skillText,connect,costumes', game: game.value }),
  (value) => {
    const cards = value.cards.filter((card) => opened.includes(card.id));
    const pick = <T,>(all: Record<string, T>, keys: (null | string)[]) =>
      Object.fromEntries(
        keys.flatMap((key) =>
          key !== null && all[key] !== undefined ? [[key, all[key]]] : [],
        ),
      );
    const connectEffects = pick(
      value.connectEffects,
      cards.map((card) => card.skillTreeConnectEffectId),
    );
    return {
      cards,
      connectEffects,
      connectExtents: pick(
        value.connectExtents,
        Object.values(connectEffects).map(
          (effect) => effect[0]?.extentGroupId ?? null,
        ),
      ),
      costumes: pick(
        value.costumes,
        cards.map((card) => card.costumeId),
      ),
      skillTexts: pick(
        value.skillTexts,
        cards.map((card) => card.id),
      ),
    };
  },
);
// The preview names the cards the link opens with. One page per
// combination of cards: not for search engines.
const preview = useShareText();
useShareMeta(() => {
  const byId = new Map(
    (data.value?.cards ?? []).map((card) => [card.id, card]),
  );
  const cards = opened.flatMap((id) => byId.get(id) ?? []);
  const query = new URLSearchParams();
  for (const key of ['ids', 'lv', 'bloom'])
    if (typeof route.query[key] === 'string') query.set(key, route.query[key]);
  const search = query.toString().replaceAll('%2C', ',');
  return {
    description:
      cards.length > 0
        ? preview('compare.description', {
            names: shareNameList(
              site.value,
              cards.map((card) => card.name),
            ),
          })
        : null,
    image:
      cards.length > 0
        ? {
            alt: preview('compare.title', { n: cards.length }),
            image: {
              game: game.value,
              ids: cards.map((card) => card.id).slice(0, shareCompareShown),
              kind: 'compare',
              site: site.value,
              total: cards.length,
            },
          }
        : undefined,
    noindex: true,
    title:
      cards.length > 0
        ? preview('compare.title', { n: cards.length })
        : t('compare.title'),
    url: search ? `${route.path}?${search}` : route.path,
  };
});

/**
 * Each card's growth (levels, weights, bloom effects, level caps), from its
 * card page's response: the list does not carry it. Null for a card the API
 * has no page for; that column then stays at its highest level.
 */
const baseURL = apiBase();
const {
  data: growthData,
  error: growthError,
  pending: growthPending,
  refresh: refreshGrowth,
} = useAsyncData<Record<string, CardDetailGrowthData | null>>(
  () => `compare-growth-${game.value}-${opened.join(',')}`,
  async () =>
    Object.fromEntries(
      await Promise.all(
        opened.map(async (id) => {
          try {
            const detail = await $fetch<{ growth: CardDetailGrowthData }>(
              `/cards/${encodeURIComponent(id)}`,
              { baseURL, query: { game: game.value }, retry: 1 },
            );
            return [id, detail.growth] as const;
          } catch (caught) {
            if ((caught as { statusCode?: number }).statusCode === 404)
              return [id, null] as const;
            throw caught;
          }
        }),
      ),
    ),
  { lazy: true },
);
const { data: membersData } = useApi<MembersResponse>(
  () => `members-${game.value}`,
  '/members',
  () => ({ game: game.value }),
);
const ready = computed(() => Boolean(data.value && growthData.value));
const loading = useLoading(
  () => (pending.value || growthPending.value) && !ready.value,
);
const skeleton = computed(() => loading.view.value.skeleton || !ready.value);
const failed = computed(
  () =>
    Boolean((error.value || growthError.value) && !ready.value) ||
    (loading.view.value.timedOut && !ready.value),
);
const retry = () =>
  loading.retry(() =>
    Promise.all([
      data.value ? undefined : refresh(),
      growthData.value ? undefined : refreshGrowth(),
    ]),
  );
/**
 * The skeleton table (P1LoadingCompare): a column for each card the link
 * names and the rows' labels, which are known before the data.
 */
const waitingTable = computed(() => ({
  columns: { '--compare-cards': String(Math.max(opened.length, 1)) },
  rows: [
    ...(['performance', 'technique', 'sense'] as const).map((key) => ({
      kind: 'stat',
      label: t(`stat.${key}`),
    })),
    { kind: 'stat', label: t('compare.total') },
    ...(['active', 'special', 'passive'] as const).map((section) => ({
      kind: 'text',
      label: t(`section.${section}` as MessageKey),
    })),
    { kind: 'text', label: t('section.leader'), sub: t('compare.anyLevel') },
    { kind: 'text', label: t('filter.connect') },
    { kind: 'text', label: t('section.connect') },
  ] as { kind: string; label: string; sub?: string }[],
}));

/** The cards of the link that exist, in the link's order. */
const cards = computed(() => {
  const byId = new Map(data.value?.cards.map((card) => [card.id, card]));
  return ids.value.flatMap((id) => {
    const card = byId.get(id);
    return card ? [card] : [];
  });
});
const skills = computed(() =>
  cards.value.map((card) => tileSkills(data.value!, card)),
);

// --- The state, mirrored in the URL: cards, levels and blooms, the filter ---
/**
 * What the link asks for when the page opens: the cards, each card's level
 * and bloom by card id (null where the link has none), and the filter. The
 * page changes this state and writes it back to the URL, so changes made in
 * quick succession all reach the address.
 */
const linkLevels = parseCompareNumbers(route.query.lv, opened.length);
const linkBlooms = parseCompareNumbers(route.query.bloom, opened.length);
const state = reactive({
  chosen: Object.fromEntries(
    opened.map((id, index) => [
      id,
      { bloom: linkBlooms[index]!, level: linkLevels[index]! },
    ]),
  ) as Record<string, { bloom: null | number; level: null | number }>,
  ids: opened,
  onlyDifferent: route.query.diff === '1',
});
/**
 * Each card's level, bloom, level cap, stats and skill levels; null for a
 * card without growth, which shows the list's (highest) values.
 */
const grown = computed(() =>
  cards.value.map((card) => {
    const growth = growthData.value?.[card.id];
    if (!growth) return null;
    const at = clampGrowth(
      growth,
      state.chosen[card.id] ?? { bloom: null, level: null },
    );
    return { ...at, max: maxLevel(growth), ...compareStats(growth, at) };
  }),
);
const onlyDifferent = computed({
  get: () => state.onlyDifferent,
  set: (value: boolean) => (state.onlyDifferent = value),
});

/**
 * Writes the state to the URL. `lv` and `bloom` are left out while every
 * card is at its default (highest level, bloom 5).
 */
watch(
  () => [state.ids, grown.value, state.onlyDifferent] as const,
  ([list, all, different]) => {
    const isDefault = all.every(
      (at) => !at || (at.bloom === MAX_BLOOM && at.level === at.max),
    );
    const byId = new Map(
      cards.value.map((card, index) => [card.id, all[index]]),
    );
    const numbers = (key: keyof CompareGrowth) =>
      isDefault || !list.length
        ? undefined
        : list
            .map((id) => {
              const at = byId.get(id);
              return at ? String(at[key]) : '';
            })
            .join(',');
    void router.replace({
      query: {
        ...route.query,
        bloom: numbers('bloom'),
        diff: different ? '1' : undefined,
        ids: list.length ? list.join(',') : undefined,
        lv: numbers('level'),
      },
    });
  },
);

const compareList = useCompare();
// After the stored list has been read, the link's list replaces it.
onNuxtReady(() => {
  if (cards.value.length) compareList.set(cards.value.map((card) => card.id));
});
function remove(id: string) {
  state.ids = cards.value.map((card) => card.id).filter((item) => item !== id);
  compareList.set(state.ids);
}
/** Sets one card's level or bloom, kept within what the card has. */
function setGrowth(index: number, patch: Partial<CompareGrowth>) {
  const card = cards.value[index];
  const growth = card && growthData.value?.[card.id];
  const current = grown.value[index];
  if (!card || !growth || !current) return;
  const next = clampGrowth(growth, {
    bloom: current.bloom,
    level: current.level,
    ...patch,
  });
  state.chosen = { ...state.chosen, [card.id]: next };
  return next;
}
function onLevel(index: number, event: Event) {
  const input = event.target as HTMLInputElement;
  const value = Number.parseInt(input.value, 10);
  const at = Number.isFinite(value)
    ? setGrowth(index, { level: value })
    : grown.value[index];
  // Show the level actually used (clamped, or the old one for junk input).
  if (at) input.value = String(at.level);
}
const resetAll = () => (state.chosen = {});

// --- Header cells ---
const asset = useAssetUrl();
const rarityStar = useRarityStar();
const memberById = computed(
  () =>
    new Map(membersData.value?.members.map((member) => [member.id, member])),
);
const art = (card: CardItem) => asset(card.images?.thumbnail);
function avatar(card: CardItem) {
  const member = memberById.value.get(card.characterId);
  const url = asset(member?.images?.icon);
  return url ? { backgroundImage: `url(${url})` } : undefined;
}
const uid = useId();

// --- Rows ---
const format = (value: number) => value.toLocaleString('en-US');
const statKeys = ['performance', 'technique', 'sense'] as const;
/** The skill level a card's text shows; past its highest, the highest. */
const ANY_LEVEL = Number.MAX_SAFE_INTEGER;

type TextCell = null | {
  caption?: string;
  level?: number;
  previous?: string;
  text: string;
};
type Row = {
  key: string;
  label: string;
  same: boolean;
  sub?: string;
} & (
  | { cells: ReturnType<typeof statCells>; kind: 'stat' }
  | { cells: TextCell[]; kind: 'text' }
  | { cells: { x: number; y: number }[][]; kind: 'range' }
);
const rows = computed<Row[]>(() => {
  const stat = (key: string, label: string, values: number[]): Row => ({
    cells: statCells(values),
    key,
    kind: 'stat',
    label,
    same: !differs(values),
  });
  const text = (
    key: string,
    label: string,
    cells: TextCell[],
    sub?: string,
  ): Row => ({
    cells,
    key,
    kind: 'text',
    label,
    same: !differs(cells.map((cell) => cell && [cell.caption, cell.text])),
    sub,
  });
  const skillKey = {
    active: 'activeSkill',
    connect: 'connectEffect',
    passive: 'passiveSkill',
    special: 'specialSkill',
  } as const;
  const levelOf = (index: number, section: keyof typeof skillKey) =>
    grown.value[index]?.skillLevels[skillKey[section]] ?? ANY_LEVEL;
  const leveled = (section: 'active' | 'passive' | 'special') =>
    text(
      section,
      t(`section.${section}` as MessageKey),
      skills.value.map((skill, index) =>
        levelText(skill.text?.[section], levelOf(index, section)),
      ),
    );
  const ranges = skills.value.map((skill) => skill.connect?.positions ?? []);
  return [
    ...statKeys.map((key) =>
      stat(
        key,
        t(`stat.${key}`),
        cards.value.map(
          (card, index) => grown.value[index]?.stats[key] ?? card.stats[key],
        ),
      ),
    ),
    stat(
      'total',
      t('compare.total'),
      cards.value.map((card, index) => grown.value[index]?.total ?? card.total),
    ),
    leveled('active'),
    leveled('special'),
    leveled('passive'),
    text(
      'leader',
      t('section.leader'),
      skills.value.map((skill) =>
        skill.text?.leader
          ? {
              caption: skill.costumeName
                ? t('compare.costume', { name: skill.costumeName })
                : undefined,
              text: skill.text.leader,
            }
          : null,
      ),
      t('compare.anyLevel'),
    ),
    {
      cells: ranges,
      key: 'range',
      kind: 'range',
      label: t('filter.connect'),
      same: !differs(
        ranges.map((cells) =>
          cells.map((cell) => `${cell.x},${cell.y}`).sort(),
        ),
      ),
    },
    text(
      'connect',
      t('section.connect'),
      skills.value.map((skill, index) =>
        levelText(skill.connect?.levels, levelOf(index, 'connect')),
      ),
    ),
  ];
});
const shownRows = computed(() =>
  onlyDifferent.value ? rows.value.filter((row) => !row.same) : rows.value,
);
/** The label column and one column per card; the add column takes the rest. */
const columns = computed(() => ({
  '--compare-cards': String(cards.value.length),
}));

// --- Copy the link ---
const copyState = ref<'copied' | 'failed' | 'idle'>('idle');
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
async function copyLink() {
  try {
    await navigator.clipboard.writeText(location.href);
    copyState.value = 'copied';
  } catch {
    // No clipboard access (permission, insecure context): say so, the
    // address bar still has the link.
    copyState.value = 'failed';
  }
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => (copyState.value = 'idle'), 3000);
}
onBeforeUnmount(() => clearTimeout(copiedTimer));
</script>

<template>
  <ErrorState v-if="failed" @retry="retry" />
  <div v-else class="page-stack">
    <div class="compare-head">
      <div>
        <nav class="breadcrumb" aria-label="breadcrumb">
          <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
          <NuxtLink :to="path('/cards')">{{ t('cards.title') }}</NuxtLink> /
          {{ t('compare.crumb') }}
        </nav>
        <h1 class="page-title">{{ t('compare.title') }}</h1>
      </div>
      <div class="compare-head__actions">
        <button
          v-if="cards.length || (skeleton && opened.length)"
          type="button"
          class="hd-btn hd-btn--secondary compare-head__copy"
          @click="copyLink"
        >
          <component
            :is="copyState === 'copied' ? Check : Copy"
            :size="18"
            aria-hidden="true"
          />
          <span aria-live="polite">{{
            t(
              copyState === 'copied'
                ? 'compare.copied'
                : copyState === 'failed'
                  ? 'compare.copyFailed'
                  : 'compare.copy',
            )
          }}</span>
        </button>
        <NuxtLink :to="path('/cards')" class="hd-btn hd-btn--ghost">
          <LinkArrow back :size="18" />{{ t('compare.back') }}
        </NuxtLink>
      </div>
    </div>
    <LoadingState v-if="skeleton" :shown="loading.view.value.skeleton">
      <CompareControls
        :only-different="false"
        class="compare-controls--bar compare-toolbar"
      />
      <div class="compare-table" :style="waitingTable.columns">
        <div class="compare-table__body">
          <div class="compare-row">
            <div class="compare-corner">
              <CompareControls
                :only-different="false"
                class="compare-corner__controls"
              />
            </div>
            <div
              v-for="n in Math.max(opened.length, 1)"
              :key="n"
              class="compare-card"
            >
              <span class="sk compare-sk__art" />
              <span class="compare-card__name"
                >&#8203;<i class="sk compare-sk__text" style="width: 80%"
              /></span>
              <span class="compare-card__member">
                <span class="sk compare-sk__avatar" />
                <i class="sk compare-sk__text" style="width: 50%" />
              </span>
              <span class="sk compare-sk__controls" />
              <span
                class="sk compare-sk__controls compare-sk__controls--bloom"
              />
            </div>
            <div class="compare-add" />
          </div>
          <div
            v-for="row in waitingTable.rows"
            :key="row.label"
            class="compare-row"
          >
            <div class="compare-label">
              {{ row.label }}
              <div v-if="row.sub">{{ row.sub }}</div>
            </div>
            <div
              v-for="n in Math.max(opened.length, 1)"
              :key="n"
              class="compare-cell"
            >
              <div v-if="row.kind === 'stat'" class="compare-stat">
                <div class="compare-stat__value">
                  <b
                    >&#8203;<i class="sk compare-sk__text" style="width: 64px"
                  /></b>
                  <span>&#8203;</span>
                </div>
                <span class="compare-stat__bar" />
              </div>
              <template v-else>
                <span class="sk compare-sk__line" />
                <span class="sk compare-sk__line compare-sk__line--short" />
              </template>
            </div>
            <div class="compare-cell compare-cell--blank" />
          </div>
        </div>
      </div>
    </LoadingState>
    <template v-else-if="data">
      <div v-if="!cards.length" class="empty-state">
        <h2>{{ t('compare.empty') }}</h2>
        <p>{{ t('compare.emptyHint') }}</p>
        <NuxtLink
          :to="path('/cards')"
          class="hd-btn hd-btn--secondary empty-state__clear"
        >
          {{ t('compare.back') }}
        </NuxtLink>
      </div>
      <template v-else>
        <CompareControls
          v-model:only-different="onlyDifferent"
          class="compare-controls--bar compare-toolbar"
          @reset="resetAll"
        />
        <div
          class="compare-table"
          role="table"
          :aria-label="t('compare.table')"
          :style="columns"
          tabindex="0"
        >
          <div class="compare-table__body">
            <div class="compare-row" role="row">
              <div class="compare-corner" role="columnheader">
                <CompareControls
                  v-model:only-different="onlyDifferent"
                  class="compare-corner__controls"
                  @reset="resetAll"
                />
              </div>
              <div
                v-for="(card, index) in cards"
                :key="card.id"
                class="compare-card"
                role="columnheader"
              >
                <button
                  type="button"
                  class="compare-card__remove"
                  :aria-label="t('compare.remove', { name: card.name })"
                  @click="remove(card.id)"
                >
                  <X :size="18" aria-hidden="true" />
                </button>
                <div class="compare-card__art">
                  <img
                    v-if="art(card)"
                    :src="art(card)!"
                    alt=""
                    loading="lazy"
                    decoding="async"
                    width="640"
                    height="360"
                  />
                  <img
                    v-if="gameIcons.attribute(card.attributeType)"
                    :src="gameIcons.attribute(card.attributeType)!"
                    :alt="t(`attr.${card.attributeType}` as MessageKey)"
                    loading="lazy"
                    class="compare-card__attr"
                    width="24"
                    height="24"
                  />
                  <span
                    class="compare-card__stars"
                    role="img"
                    :aria-label="t('rarity.stars', { n: card.rarity })"
                  >
                    <img
                      v-for="n in card.rarity"
                      :key="n"
                      :src="rarityStar"
                      alt=""
                      loading="lazy"
                    />
                  </span>
                </div>
                <NuxtLink
                  :to="path(`/cards/${encodeURIComponent(card.id)}`)"
                  class="compare-card__name"
                  :lang="gameLanguageTags[game]"
                  >{{ card.name }}</NuxtLink
                >
                <span class="compare-card__member">
                  <span
                    class="avatar"
                    :style="avatar(card)"
                    aria-hidden="true"
                  />
                  <span :lang="gameLanguageTags[game]">{{
                    card.characterName
                  }}</span>
                </span>
                <div
                  v-if="grown[index]"
                  class="compare-card__growth"
                  role="group"
                  :aria-label="t('compare.growth', { name: card.name })"
                >
                  <div class="compare-card__control">
                    <span :id="`${uid}-level-${index}`">{{
                      t('compare.cardLevel')
                    }}</span>
                    <div class="compare-stepper">
                      <button
                        type="button"
                        :aria-label="t('compare.levelDown')"
                        :disabled="grown[index]!.level <= 1"
                        @click="
                          setGrowth(index, { level: grown[index]!.level - 1 })
                        "
                      >
                        −
                      </button>
                      <input
                        type="number"
                        inputmode="numeric"
                        min="1"
                        :max="grown[index]!.max"
                        :value="grown[index]!.level"
                        :aria-labelledby="`${uid}-level-${index}`"
                        @change="onLevel(index, $event)"
                      />
                      <button
                        type="button"
                        :aria-label="t('compare.levelUp')"
                        :disabled="grown[index]!.level >= grown[index]!.max"
                        @click="
                          setGrowth(index, { level: grown[index]!.level + 1 })
                        "
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div class="compare-card__control">
                    <span aria-hidden="true">{{ t('compare.cardBloom') }}</span>
                    <BloomStages
                      :model-value="grown[index]!.bloom"
                      :max="MAX_BLOOM"
                      :label="t('compare.cardBloom')"
                      class="compare-bloom"
                      @update:model-value="
                        (n) => n !== undefined && setGrowth(index, { bloom: n })
                      "
                    />
                  </div>
                </div>
              </div>
              <div class="compare-add" role="columnheader">
                <NuxtLink :to="path('/cards')" class="compare-add__link">
                  <Plus :size="24" aria-hidden="true" />
                  {{ t('compare.add') }}
                  <span>{{ t('compare.unlimited') }}</span>
                </NuxtLink>
              </div>
            </div>
            <div
              v-for="row in shownRows"
              :key="row.key"
              class="compare-row"
              role="row"
            >
              <div class="compare-label" role="rowheader">
                {{ row.label }}
                <div v-if="row.sub">{{ row.sub }}</div>
              </div>
              <template v-if="row.kind === 'stat'">
                <div
                  v-for="(cell, index) in row.cells"
                  :key="cards[index]!.id"
                  class="compare-cell"
                  role="cell"
                >
                  <div class="compare-stat">
                    <div
                      class="compare-stat__value"
                      :class="{ 'compare-stat__value--top': cell.top }"
                    >
                      <b>{{ format(cell.value) }}</b>
                      <span v-if="cell.top" class="compare-stat__top">{{
                        t('compare.top')
                      }}</span>
                      <span v-else>-{{ format(cell.gap) }}</span>
                    </div>
                    <span class="compare-stat__bar" aria-hidden="true">
                      <span
                        :class="{ 'compare-stat__fill--top': cell.top }"
                        :style="{ width: `${cell.share}%` }"
                      />
                    </span>
                  </div>
                </div>
              </template>
              <template v-else-if="row.kind === 'text'">
                <div
                  v-for="(cell, index) in row.cells"
                  :key="cards[index]!.id"
                  class="compare-cell"
                  role="cell"
                  :lang="cell ? gameLanguageTags[game] : undefined"
                >
                  <template v-if="cell">
                    <div v-if="cell.caption" class="compare-cell__caption">
                      {{ cell.caption }}
                    </div>
                    <span
                      v-if="cell.level !== undefined"
                      class="compare-cell__level"
                      >{{
                        t('display.level', { n: cell.level })
                      }}</span><SkillText
                      :text="cell.text"
                      :previous="cell.previous"
                    />
                  </template>
                  <span v-else class="compare-cell__none">{{
                    t('compare.none')
                  }}</span>
                </div>
              </template>
              <template v-else>
                <div
                  v-for="(cell, index) in row.cells"
                  :key="cards[index]!.id"
                  class="compare-cell"
                  role="cell"
                >
                  <div v-if="cell.length" class="compare-range">
                    <ConnectGrid
                      :positions="cell"
                      :label="t('compare.rangeLabel', { n: cell.length })"
                    />
                    <span>{{ t('compare.cells', { n: cell.length }) }}</span>
                  </div>
                  <span v-else class="compare-cell__none">{{
                    t('compare.none')
                  }}</span>
                </div>
              </template>
              <div class="compare-cell compare-cell--blank" role="cell" />
            </div>
          </div>
        </div>
        <p v-if="onlyDifferent && !shownRows.length" class="compare-note">
          {{ t('compare.allSame') }}
        </p>
        <p class="compare-note">{{ t('compare.note') }}</p>
      </template>
    </template>
  </div>
</template>

<style scoped>
.compare-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
}
.compare-head__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.compare-head__actions .hd-btn {
  gap: 8px;
  color: var(--text-brand);
  text-decoration: none;
}

/* A bar on the line of the text it stands for. */
.compare-sk__text {
  display: inline-block;
  height: 0.8em;
  vertical-align: -0.05em;
}
.compare-sk__art {
  aspect-ratio: 16 / 10;
  border-radius: 12px;
}
.compare-sk__avatar {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 999px;
}
/* The same height as the level stepper and the bloom control. */
.compare-sk__controls {
  width: 100%;
  height: 36px;
  border-radius: 10px;
}
.compare-sk__controls--bloom {
  height: 34px;
  margin-top: -4px;
}
.compare-sk__line {
  height: 12px;
}
.compare-sk__line + .compare-sk__line {
  margin-top: 8px;
}
.compare-sk__line--short {
  width: 78%;
}
.compare-table {
  --compare-label: 180px;
  --compare-card: 264px;
  border: 1px solid var(--border);
  border-radius: 16px;
  overflow-x: auto;
}
.compare-table__body {
  min-width: max-content;
}
/* The add column takes what the cards leave, so every row reaches the
   table's right edge however few cards there are. */
.compare-row {
  display: grid;
  grid-template-columns:
    var(--compare-label) repeat(var(--compare-cards), var(--compare-card))
    minmax(var(--compare-card), 1fr);
  background: var(--surface);
}
/* Hovering a row tints all of it, the sticky label too (it inherits the
   row's background). The mix follows the member theme: #fff4f4 in light
   mode for the default theme. Not the head row, and not on touch. */
@media (hover: hover) {
  .compare-row[role='row']:not(:first-child):hover {
    background: color-mix(in srgb, var(--surface), var(--brand-subtle) 45%);
  }
}

/* The first row: the controls, then one head per card. The corner stays
   put with the labels below it while the cards scroll sideways. */
.compare-corner {
  position: sticky;
  left: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: var(--space-4);
  background: inherit;
  box-shadow: 1px 0 0 var(--border);
}
/* Phones show the controls above the table instead. */
.page-stack .compare-toolbar {
  display: none;
}
.compare-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: var(--space-4);
  border-left: 1px solid var(--border);
}
.compare-card__remove {
  position: absolute;
  right: 8px;
  top: 8px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 99px;
  background: var(--surface);
  color: var(--text-muted);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 1px 3px #0000002a;
  cursor: pointer;
}
.compare-card__art {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  border-radius: 12px;
  background: var(--surface-sunken);
}
.compare-card__art > img:first-child {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
/* The icon (8 + 24px) and the star column (10 + 20px) share a centre line. */
.compare-card__art .compare-card__attr {
  position: absolute;
  left: 8px;
  top: 8px;
  display: block;
  width: 24px;
  height: 24px;
  object-fit: contain;
}
.compare-card__stars {
  position: absolute;
  left: 10px;
  bottom: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 5px;
}
/* Small enough that five stars stay clear of the attribute icon. */
.compare-card__stars img {
  display: block;
  width: 20px;
  height: 20px;
  margin-top: -5px;
}
.compare-card__name {
  font-size: 16px;
  line-height: 22px;
  font-weight: 700;
  color: var(--text);
  text-decoration: none;
  overflow-wrap: anywhere;
}
@media (hover: hover) {
  .compare-card__name:hover {
    text-decoration: underline;
  }
}
.compare-card__member {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--text-muted);
}
.compare-card__member .avatar {
  flex: none;
  width: 24px;
  height: 24px;
}
/* Level and bloom: one full-width row each, labels in a narrow column.
   Level is a stepper, bloom the segmented 0-5 control. */
.compare-card__growth {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.compare-card__control {
  display: grid;
  grid-template-columns: 32px 1fr;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted);
}
.compare-stepper {
  display: grid;
  grid-template-columns: 36px 1fr 36px;
  align-items: center;
  border: 1px solid var(--border-control);
  border-radius: 10px;
  background: var(--surface);
  overflow: hidden;
}
.compare-stepper button {
  height: 34px;
  border: 0;
  background: transparent;
  color: var(--text-brand);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.compare-stepper button:disabled {
  color: var(--text-muted);
  opacity: 0.5;
  cursor: default;
}
.compare-stepper input {
  width: 100%;
  min-width: 0;
  height: 34px;
  padding: 0;
  border: 0;
  border-inline: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: center;
  appearance: textfield;
  -moz-appearance: textfield;
}
.compare-stepper input::-webkit-inner-spin-button,
.compare-stepper input::-webkit-outer-spin-button {
  margin: 0;
  -webkit-appearance: none;
}
.compare-stepper button:focus-visible,
.compare-stepper input:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
  border-radius: 8px;
}
/* The shared bloom control, a little smaller in the narrow columns. */
.compare-bloom {
  --bloom-font-size: 13px;
  --bloom-weight: 400;
}
.compare-add {
  display: flex;
  padding: var(--space-4);
  border-left: 1px solid var(--border);
}
.compare-add__link {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 200px;
  border: 2px dashed var(--border);
  border-radius: 12px;
  color: var(--text-muted);
  font-size: 14px;
  text-decoration: none;
}
@media (hover: hover) {
  .compare-add__link:hover {
    border-color: var(--border-control);
    color: var(--text);
  }
}
.compare-add__link span {
  font-size: 12px;
}

/* The rows: a label that stays put while the cards scroll sideways. */
.compare-label {
  position: sticky;
  left: 0;
  z-index: 1;
  padding: 14px var(--space-4);
  border-top: 1px solid var(--border);
  background: inherit;
  box-shadow: 1px 0 0 var(--border);
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 700;
}
.compare-label div {
  font-size: 12px;
  font-weight: 400;
}
.compare-cell {
  min-width: 0;
  padding: 14px var(--space-4);
  border-top: 1px solid var(--border);
  border-left: 1px solid var(--border);
  font-size: 14px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
.compare-cell__caption {
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--text-muted);
}
.compare-cell__level {
  display: inline-block;
  margin-right: 6px;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--surface-sunken);
  color: var(--text-muted);
  font-size: 12px;
  line-height: 20px;
  font-weight: 700;
  vertical-align: 1px;
}
.compare-cell__none {
  color: var(--text-muted);
}
.compare-stat {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.compare-stat__value {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.compare-stat__value b {
  font-size: 16px;
  color: var(--text);
}
.compare-stat__value--top b,
.compare-stat__top {
  color: var(--text-brand);
}
.compare-stat__top {
  font-weight: 700;
}
.compare-stat__bar {
  height: 8px;
  overflow: hidden;
  border-radius: 99px;
  background: var(--surface-sunken);
}
.compare-stat__bar span {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--brand-muted);
}
.compare-stat__bar .compare-stat__fill--top {
  background: var(--action);
}
.compare-range {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.compare-range svg {
  flex: none;
  width: 72px;
  height: 72px;
}
.compare-note {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted);
}

/* Phones: the label column narrows to 104px and the cards to 232px
   (P1Compare), so the label, one whole card and part of the next fit the
   window. The corner is too narrow for the controls, so they move to a
   toolbar above the table (no design) and the corner lines up with the
   labels below it. */
@media (max-width: 640px) {
  .compare-table {
    --compare-label: 104px;
    --compare-card: 232px;
  }
  .page-stack .compare-toolbar {
    display: flex;
  }
  .compare-corner {
    padding: 0;
  }
  .compare-corner .compare-corner__controls {
    display: none;
  }
  .compare-label {
    padding: 12px 8px 12px 12px;
    font-size: 12px;
    line-height: 18px;
    overflow-wrap: anywhere;
  }
  .compare-label div {
    font-size: 11px;
  }
  .compare-card,
  .compare-add,
  .compare-cell {
    padding-inline: var(--space-3);
  }
}
</style>
