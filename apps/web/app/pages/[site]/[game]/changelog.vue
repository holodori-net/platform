<script setup lang="ts">
import type { CardsResponse } from '~/utils/api-types';

import {
  type ChangedCard,
  changedCardIds,
  changeGroups,
  readShown,
  type VersionEntry,
  type VersionsResponse,
} from '~/utils/changelog';
import { gameLanguageTags } from '~/utils/locales';

/**
 * The data changelog (P1Changelog): the versions of the data that went live
 * and changed something, newest first, with the cards they added, changed
 * and removed.
 */
const { game, path, t } = useSite();
const a = useAboutText();
const lang = computed(() => gameLanguageTags[game.value]);
const preview = useShareText();
useShareMeta(() => ({
  description: preview('changelog.description'),
  title: t('footer.changelog'),
}));

/** Lists longer than this start folded. */
const foldAbove = 20;

const baseURL = apiBase();
/** Shown versions from a cursor on, reading past those that changed nothing. */
const readVersions = (cursor?: string) =>
  readShown(
    (at) =>
      $fetch<VersionsResponse>('/versions', {
        baseURL,
        query: { cursor: at, game: game.value },
        retry: 1,
      }),
    cursor,
  );
/**
 * What the page shows of the cards the versions mention. Cards the list no
 * longer has stay out and are shown by id.
 */
async function cardsOf(versions: VersionEntry[]) {
  const ids = new Set(changedCardIds(versions));
  if (ids.size === 0) return {};
  const list = await $fetch<Pick<CardsResponse, 'cards'>>('/cards', {
    baseURL,
    query: { fields: 'cards', game: game.value },
  }).catch(() => null);
  const cards: Record<string, ChangedCard> = {};
  for (const card of list?.cards ?? []) {
    if (ids.has(card.id)) {
      cards[card.id] = {
        characterName: card.characterName,
        name: card.name,
        rarity: card.rarity,
      };
    }
  }
  return cards;
}

const { data, error, refresh } = await useAsyncData(
  () => `changelog-${game.value}`,
  async () => {
    const page = await readVersions();
    return { ...page, cards: await cardsOf(page.versions) };
  },
  { watch: [game] },
);
if (import.meta.server && error.value) {
  const event = useRequestEvent();
  if (event) setResponseStatus(event, 503);
}

// Earlier pages, loaded on request and kept beside the first one.
const earlier = ref<VersionEntry[]>([]);
const earlierCards = ref<Record<string, ChangedCard>>({});
const cursor = ref<null | string>();
const loading = ref(false);
const failed = ref(false);
watch(data, () => {
  earlier.value = [];
  earlierCards.value = {};
  cursor.value = undefined;
  failed.value = false;
});
const nextCursor = computed(() =>
  cursor.value === undefined ? (data.value?.nextCursor ?? null) : cursor.value,
);
async function more() {
  if (!nextCursor.value || loading.value) return;
  loading.value = true;
  failed.value = false;
  try {
    const page = await readVersions(nextCursor.value);
    const cards = await cardsOf(page.versions);
    earlier.value = [...earlier.value, ...page.versions];
    earlierCards.value = { ...earlierCards.value, ...cards };
    cursor.value = page.nextCursor;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

const entries = computed(() => {
  const cards = { ...data.value?.cards, ...earlierCards.value };
  return [...(data.value?.versions ?? []), ...earlier.value].map((entry) => ({
    ...entry,
    groups: (changeGroups(entry) ?? []).map((group) => ({
      ...group,
      cards: group.ids.map((id) => ({ id, ...cards[id] })),
      folded: group.ids.length > foldAbove,
    })),
  }));
});
</script>

<template>
  <ErrorState v-if="error" @retry="refresh()" />
  <div v-else class="page-stack changelog">
    <header>
      <h1 class="page-title">{{ t('footer.changelog') }}</h1>
      <p class="changelog__intro">{{ a('changelog.intro') }}</p>
    </header>

    <p v-if="entries.length === 0" class="changelog__empty">
      {{ a('changelog.empty') }}
    </p>
    <section v-else class="changelog__list">
      <ol>
        <li
          v-for="entry in entries"
          :key="entry.masterVersion"
          class="changelog-entry"
          :style="{ '--list-comma': `'${a('changelog.comma')}'` }"
        >
          <div class="changelog-entry__when">
            <b><SiteTime :datetime="entry.builtAt" /></b>
            <span>{{ entry.masterVersion.slice(0, 7) }}</span>
          </div>
          <dl class="changelog-entry__rows">
            <div v-for="group in entry.groups" :key="group.kind">
              <dt>{{ a(`changelog.${group.kind}`) }}</dt>
              <dd>
                <component
                  :is="group.folded ? 'details' : 'div'"
                  class="changelog-entry__cards"
                >
                  <component :is="group.folded ? 'summary' : 'span'"
                    ><b>{{ group.cards.length }}</b> {{ a('changelog.unit')
                    }}<template v-if="!group.folded">{{
                      a('changelog.colon')
                    }}</template></component
                  >
                  <ul>
                    <li v-for="card in group.cards" :key="card.id">
                      <NuxtLink :to="path(`/cards/${card.id}`)"
                        ><span v-if="card.name" :lang="lang">{{
                          card.name
                        }}</span
                        ><code v-else>{{ card.id }}</code></NuxtLink
                      >
                    </li>
                  </ul>
                </component>
              </dd>
            </div>
            <div>
              <dt>{{ a('changelog.cards') }}</dt>
              <dd>{{ a('changelog.total', { n: entry.cards }) }}</dd>
            </div>
          </dl>
        </li>
        <template v-if="loading">
          <li
            v-for="n in 2"
            :key="`sk-${n}`"
            class="changelog-entry changelog-entry--sk"
            aria-hidden="true"
          >
            <span class="sk" style="width: 140px; height: 16px" />
            <span class="sk" style="width: 70%; height: 12px" />
            <span class="sk" style="width: 50%; height: 12px" />
          </li>
        </template>
      </ol>
      <div
        v-if="nextCursor"
        class="changelog__more"
        :class="{ 'changelog__more--failed': failed }"
        :aria-busy="loading"
      >
        <template v-if="failed">
          <p role="alert">{{ a('changelog.moreFailed') }}</p>
          <button type="button" class="hd-btn hd-btn--secondary" @click="more">
            {{ t('error.retry') }}
          </button>
        </template>
        <button
          v-else
          type="button"
          class="hd-btn hd-btn--secondary"
          :disabled="loading"
          @click="more"
        >
          <template v-if="loading"
            ><span class="spin" aria-hidden="true" />{{
              t('common.loading')
            }}</template
          >
          <template v-else>{{ a('changelog.more') }}</template>
        </button>
        <p v-if="loading" class="hd-sr" role="status">
          {{ t('common.loading') }}
        </p>
      </div>
      <p v-else-if="entries.length > 0" class="changelog__end">
        {{ a('changelog.end') }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.changelog {
  width: 100%;
  max-width: 896px;
  margin: 0 auto;
}
.changelog__intro {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--text-muted);
}
.changelog__empty {
  color: var(--text-muted);
}
.changelog__list {
  padding: 4px 20px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}
.changelog__list ol {
  list-style: none;
  margin: 0;
  padding: 0;
}
.changelog-entry {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 24px;
  padding: 14px 0;
}
.changelog-entry + .changelog-entry {
  border-top: 1px solid var(--border);
}
.changelog-entry__when {
  flex: none;
  width: 160px;
  display: flex;
  flex-direction: column;
}
.changelog-entry__when b {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.changelog-entry__when span {
  font-size: 12px;
  color: var(--text-muted);
  font-family: ui-monospace, monospace;
}
.changelog-entry__rows {
  flex: 1 1 260px;
  min-width: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 14px;
  line-height: 22px;
}
.changelog-entry__rows > div {
  display: flex;
  gap: 10px;
}
.changelog-entry__rows dt {
  flex: none;
  width: 72px;
  color: var(--text-muted);
}
.changelog-entry__rows dd {
  flex: 1 1 0;
  min-width: 0;
  margin: 0;
}
/* The cards of a change read as one sentence: a count, then the names. */
.changelog-entry__cards ul,
.changelog-entry__cards li {
  display: inline;
  margin: 0;
  padding: 0;
  list-style: none;
}
.changelog-entry__cards li + li::before {
  content: var(--list-comma);
}
.changelog-entry__cards a {
  font-weight: 500;
}
.changelog-entry__cards code {
  font-size: 13px;
}
.changelog-entry__cards summary {
  cursor: pointer;
  color: var(--text-brand);
}
details.changelog-entry__cards ul {
  display: block;
  margin-top: 4px;
}
/* Load more, its failure and the end close the list's own panel
   (P1LoadingParts 7). */
.changelog__more {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 0;
}
.changelog__more--failed,
.changelog__end {
  border-top: 1px solid var(--border);
}
.changelog__more--failed {
  padding-top: 16px;
}
.changelog__more p {
  margin: 0;
  font-size: 13px;
  color: var(--text);
}
.changelog__more .hd-btn {
  gap: 8px;
}
.changelog__end {
  margin: 0;
  padding: 12px 0;
  text-align: center;
  font-size: 13px;
  color: var(--text-muted);
}
/* The rows of the next page while it loads. */
.changelog-entry--sk {
  flex-direction: column;
  gap: 8px;
}

@media (max-width: 640px) {
  .changelog__list {
    padding: 4px 16px;
  }
}
</style>
