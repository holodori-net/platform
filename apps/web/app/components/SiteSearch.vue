<script setup lang="ts">
import { Search, X } from '@lucide/vue';

import type { SiteSearchResults } from '~/composables/useSiteSearch';

import { useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';
import { formatLength } from '~/utils/music';
import { singerLine } from '~/utils/site-search';

/**
 * The site search (P1Search, P2Search): suggestions for members, cards and
 * songs as the visitor types, found in the browser. Enter without a chosen
 * suggestion opens the search page. In the header, phones get a button that
 * opens the field below the header; the home page has its own large field
 * (P2Home 1), which works the same.
 */
const props = withDefaults(
  defineProps<{
    /** The field's text, when it differs from the header's. */
    placeholder?: string;
    variant?: 'header' | 'home';
  }>(),
  { placeholder: undefined, variant: 'header' },
);
const memberLimit = 3;
const cardLimit = 5;
const songLimit = 3;
const typingPause = 150;
const home = computed(() => props.variant === 'home');
const listId = useId();

const { game, path, t } = useSite();
const s = useSearchText();
const route = useRoute();
const asset = useAssetUrl();
const { find, load } = useSiteSearch();
const music = useMusicText();
const lang = computed(() => gameLanguageTags[game.value]);

const searchPath = computed(() => path('/search'));
const routeQuery = () =>
  route.path === searchPath.value && typeof route.query.q === 'string'
    ? route.query.q
    : '';

const root = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
const text = ref(routeQuery());
const open = ref(false);
const phoneOpen = ref(false);
const failed = ref(false);
/**
 * Whether the index has come: only the first search waits for it
 * (P1LoadingParts 3), with a 搜尋中… row over skeleton rows.
 */
const ready = ref(false);
/** The results of `found.query`; null until the first search finishes. */
const found = ref<null | (SiteSearchResults & { query: string })>(null);
const active = ref(-1);
/** A mouse marks the row under it; a finger scrolling the list does not. */
function onOptionMove(event: PointerEvent, index: number) {
  if (event.pointerType !== 'touch') active.value = index;
}

interface Option {
  image: null | string;
  kind: 'card' | 'member' | 'song';
  line: string;
  name: string;
  to: string;
}
const members = computed<Option[]>(() =>
  (found.value?.members ?? []).slice(0, memberLimit).map((member) => ({
    image: asset(member.icon),
    kind: 'member',
    line: [member.group, s('member.page')].filter(Boolean).join(' · '),
    name: member.name,
    to: path(`/members/${encodeURIComponent(member.id)}`),
  })),
);
const cards = computed<Option[]>(() =>
  (found.value?.cards ?? []).slice(0, cardLimit).map((card) => ({
    image: asset(card.images?.thumbnail),
    kind: 'card',
    line: `${card.characterName} · ${s('rarity', { n: card.rarity })}`,
    name: card.name,
    to: path(`/cards/${encodeURIComponent(card.id)}`),
  })),
);
const songs = computed<Option[]>(() =>
  (found.value?.songs ?? []).slice(0, songLimit).map((song) => ({
    image: asset(song.images.jacketThumbnail),
    kind: 'song',
    // "Ouro Kronii · 原創 · 1:37" (P2Search 1).
    line: [
      singerLine(song, found.value?.singers ?? new Map()),
      music(`category.${song.category}`),
      formatLength(song.length),
    ]
      .filter(Boolean)
      .join(' · '),
    name: song.title,
    to: path(`/music/${encodeURIComponent(song.id)}`),
  })),
);
/** The groups in the order of the header's links; empty ones are hidden. */
const groups = computed(() => {
  let start = 0;
  return (
    [
      ['members', members.value],
      ['cards', cards.value],
      ['songs', songs.value],
    ] as const
  ).map(([kind, items]) => {
    const group = { items, kind, start };
    start += items.length;
    return group;
  });
});
const options = computed(() => [
  ...members.value,
  ...cards.value,
  ...songs.value,
]);
const total = computed(
  () =>
    (found.value?.members.length ?? 0) +
    (found.value?.cards.length ?? 0) +
    (found.value?.songs.length ?? 0),
);
const query = computed(() => text.value.trim());
const shown = computed(() => open.value && query.value !== '');
/** The index's first download, given up on after 10s. */
const waiting = useLoading(() => shown.value && !ready.value && !failed.value);
const unavailable = computed(
  () => failed.value || (waiting.view.value.timedOut && !ready.value),
);
/** The rows shown while the index downloads (P2LoadingSearch 1). */
const skeletonGroups = [
  { image: 'member', kind: 'members', rows: 1 },
  { image: 'card', kind: 'cards', rows: 2 },
  { image: 'song', kind: 'songs', rows: 2 },
] as const;
function retry() {
  failed.value = false;
  void waiting.retry(search);
}
/** Whether the suggestions are those of the text now in the field. */
const fresh = computed(() => found.value?.query === query.value);
const optionId = (index: number) => `${listId}-option-${index}`;

let timer: ReturnType<typeof setTimeout> | undefined;
let composing = false;
async function search() {
  const typed = query.value;
  if (!typed) {
    found.value = null;
    return;
  }
  try {
    const results = await find(typed);
    // A slower, older search must not replace a newer one.
    if (typed !== query.value) return;
    found.value = { ...results, query: typed };
    failed.value = false;
    ready.value = true;
  } catch {
    if (typed !== query.value) return;
    found.value = null;
    failed.value = true;
  }
  active.value = -1;
}
function schedule() {
  clearTimeout(timer);
  if (composing) return;
  open.value = true;
  timer = setTimeout(() => void search(), typingPause);
}
function onFocus() {
  // The index is first downloaded here, not with the page.
  load().catch(() => {});
  if (query.value) {
    open.value = true;
    if (found.value?.query !== query.value) void search();
  }
}
function onCompositionEnd() {
  composing = false;
  schedule();
}

function close() {
  open.value = false;
  active.value = -1;
}
/** Closes the suggestions as a result is opened, before its page loads. */
function leave() {
  close();
  phoneOpen.value = false;
  input.value?.blur();
}
function pick() {
  leave();
  text.value = '';
}
function move(step: number) {
  const count = options.value.length;
  if (!shown.value || !fresh.value || count === 0) return;
  // One step past either end is the field itself, with nothing chosen.
  const next = active.value + step;
  active.value = next < -1 ? count - 1 : next >= count ? -1 : next;
}
async function submit() {
  clearTimeout(timer);
  const chosen = fresh.value ? options.value[active.value] : undefined;
  if (chosen) {
    pick();
    await navigateTo(chosen.to);
    return;
  }
  if (!query.value) return;
  leave();
  await navigateTo({ path: searchPath.value, query: { q: query.value } });
}
function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (!open.value) onFocus();
    else move(1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    move(-1);
  } else if (event.key === 'Escape') {
    if (shown.value) {
      event.preventDefault();
      close();
    } else if (phoneOpen.value) {
      phoneOpen.value = false;
    }
  }
}

async function togglePhone() {
  phoneOpen.value = !phoneOpen.value;
  if (phoneOpen.value) {
    await nextTick();
    input.value?.focus();
  } else {
    close();
  }
}
/** `/` focuses the header search from anywhere outside a field. */
async function slash(event: KeyboardEvent) {
  if (home.value) return;
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey)
    return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  if (input.value?.offsetParent === null) phoneOpen.value = true;
  await nextTick();
  input.value?.focus();
  input.value?.select();
}
function outside(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) {
    close();
    phoneOpen.value = false;
  }
}
onMounted(() => {
  document.addEventListener('keydown', slash);
  document.addEventListener('pointerdown', outside);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  document.removeEventListener('keydown', slash);
  document.removeEventListener('pointerdown', outside);
});
watch(
  () => route.fullPath,
  () => {
    // A page can finish loading after the visitor has begun the next search.
    if (document.activeElement === input.value) return;
    clearTimeout(timer);
    close();
    phoneOpen.value = false;
    text.value = routeQuery();
  },
);
</script>

<template>
  <div
    ref="root"
    class="site-search-box"
    :class="{
      'site-search-box--open': phoneOpen,
      'site-search-box--home': home,
    }"
  >
    <button
      v-if="!home"
      type="button"
      class="header-icon"
      :aria-label="phoneOpen ? t('search.clear') : s('open')"
      :aria-expanded="phoneOpen"
      @click="togglePhone"
    >
      <X v-if="phoneOpen" :size="22" aria-hidden="true" />
      <Search v-else :size="22" aria-hidden="true" />
    </button>
    <form
      class="site-search-box__form"
      role="search"
      :action="searchPath"
      @submit.prevent="submit"
    >
      <label class="site-search" :class="{ 'site-search--home': home }">
        <Search :size="home ? 20 : 18" aria-hidden="true" />
        <span class="hd-sr">{{ t('search.label') }}</span>
        <input
          ref="input"
          v-model="text"
          type="search"
          name="q"
          role="combobox"
          autocomplete="off"
          enterkeyhint="search"
          aria-autocomplete="list"
          :aria-controls="listId"
          :aria-keyshortcuts="home ? undefined : '/'"
          :aria-expanded="shown"
          :aria-activedescendant="active >= 0 ? optionId(active) : undefined"
          :placeholder="props.placeholder ?? t('search.placeholder')"
          @focus="onFocus"
          @input="schedule"
          @keydown="onKeydown"
          @compositionstart="composing = true"
          @compositionend="onCompositionEnd"
        />
      </label>
      <!-- A div: a section may not take the listbox role. -->
      <div
        v-show="shown"
        :id="listId"
        class="search-suggest"
        role="listbox"
        :aria-label="s('suggestions')"
      >
        <template v-if="found && options.length > 0">
          <div class="search-suggest__scroll">
            <template v-for="group in groups" :key="group.kind">
              <div
                v-if="group.items.length > 0"
                role="group"
                class="search-suggest__groupbox"
                :aria-label="s(`group.${group.kind}`)"
              >
                <span class="search-suggest__group" aria-hidden="true">{{
                  s(`group.${group.kind}`)
                }}</span>
                <NuxtLink
                  v-for="(option, index) in group.items"
                  :id="optionId(group.start + index)"
                  :key="option.to"
                  :to="option.to"
                  role="option"
                  tabindex="-1"
                  class="search-suggest__option"
                  @click="pick"
                  :aria-selected="active === group.start + index"
                  @pointermove="onOptionMove($event, group.start + index)"
                >
                  <span
                    class="search-suggest__image"
                    :class="`search-suggest__image--${option.kind}`"
                    :style="
                      option.image
                        ? { backgroundImage: `url(${option.image})` }
                        : undefined
                    "
                    aria-hidden="true"
                  />
                  <span class="search-suggest__text">
                    <b :lang="lang">{{ option.name }}</b>
                    <span :lang="option.kind === 'song' ? lang : undefined">{{
                      option.line
                    }}</span>
                  </span>
                </NuxtLink>
              </div>
            </template>
          </div>
          <NuxtLink
            :to="{ path: searchPath, query: { q: found.query } }"
            class="search-suggest__all"
            @click="leave"
            tabindex="-1"
          >
            {{ s('viewAll', { n: total }) }}
            <kbd aria-hidden="true">Enter</kbd>
          </NuxtLink>
        </template>
        <PartError
          v-else-if="unavailable"
          :title="s('failed')"
          :hint="s('failedHint')"
          @retry="retry"
        />
        <div v-else-if="found" class="search-suggest__none">
          <b :lang="lang">{{ s('none.title', { q: found.query }) }}</b>
          <p>{{ s('none.hint') }}</p>
        </div>
        <div v-else-if="!ready" class="search-suggest__scroll" aria-busy="true">
          <p class="hd-sr" role="status">{{ s('loading') }}</p>
          <div
            v-for="group in skeletonGroups"
            :key="group.kind"
            class="search-suggest__groupbox"
            aria-hidden="true"
          >
            <span class="search-suggest__group">{{
              s(`group.${group.kind}`)
            }}</span>
            <div
              v-for="n in group.rows"
              :key="n"
              class="search-suggest__sk-row"
            >
              <span
                class="sk search-suggest__sk-image"
                :class="`search-suggest__sk-image--${group.image}`"
              />
              <span class="search-suggest__text">
                <span class="sk search-suggest__sk-name" />
                <span class="sk search-suggest__sk-line" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </form>
  </div>
</template>

<style scoped>
.site-search-box {
  position: relative;
  display: flex;
  /* 240px wide, narrowing to 180px when the header is short of room. */
  flex: 0 1 240px;
  min-width: 180px;
}
.site-search-box__form {
  flex: 1;
  min-width: 0;
}
.site-search:focus-within {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}
.site-search input::-webkit-search-cancel-button {
  display: none;
}

/* The home page's large field (P1Home 1), on every width. */
.site-search-box--home {
  flex: 1;
  min-width: 0;
}
.site-search.site-search--home {
  display: flex;
  gap: 10px;
  min-height: 52px;
  padding: 0 16px;
  border-radius: 12px;
}
.site-search--home:focus-within {
  outline-offset: 2px;
}
.site-search--home input {
  font-size: 16px;
}

.search-suggest {
  position: absolute;
  right: 0;
  top: calc(100% + 10px);
  z-index: 30;
  width: 420px;
  max-width: calc(100vw - 2 * var(--page-inset));
  /* Taller than the screen, the groups scroll and the footer stays. */
  max-height: calc(100dvh - 76px);
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: var(--shadow-2);
}
.site-search-box--home .search-suggest {
  left: 0;
  right: auto;
  top: calc(100% + 8px);
  width: min(100%, 420px);
  max-width: none;
}
.search-suggest__scroll {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.search-suggest__groupbox {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.search-suggest__group {
  padding: 8px 10px 4px;
  font-size: 12px;
  font-weight: 700;
  line-height: 18px;
  color: var(--text-muted);
}
.search-suggest__groupbox:first-child .search-suggest__group {
  padding-top: 4px;
}
.search-suggest__option {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border-radius: 10px;
  text-decoration: none;
  color: var(--text);
}
.search-suggest__option[aria-selected='true'] {
  background: var(--brand-subtle);
}
.search-suggest__image {
  flex: none;
  height: 32px;
  background: var(--surface-sunken) center / cover no-repeat;
}
/* The avatar and the jacket sit in the width of a card's 56px picture, so
   every name starts on one line (P2Search 1). */
.search-suggest__image--member {
  width: 32px;
  margin: 0 12px;
  border-radius: 999px;
  background-color: var(--decor-brand);
}
.search-suggest__image--card {
  width: 56px;
  border-radius: 6px;
}
.search-suggest__image--song {
  width: 32px;
  margin: 0 12px;
  border-radius: 6px;
}
.search-suggest__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.search-suggest__text b {
  font-size: 14px;
  line-height: 20px;
  color: var(--text);
}
.search-suggest__text b,
.search-suggest__text > span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.search-suggest__all {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
  padding: 10px;
  border-top: 1px solid var(--border);
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
}
.search-suggest__all kbd {
  font: inherit;
  font-size: 12px;
  font-weight: 400;
  color: var(--text-muted);
}
.search-suggest__sk-image {
  flex: none;
  height: 32px;
}
.search-suggest__sk-image--member {
  width: 32px;
  margin: 0 12px;
  border-radius: 999px;
}
.search-suggest__sk-image--card {
  width: 56px;
}
.search-suggest__sk-image--song {
  width: 32px;
  margin: 0 12px;
}
.search-suggest__sk-name {
  width: 52%;
  height: 14px;
  margin: 3px 0;
}
.search-suggest__sk-line {
  width: 30%;
  height: 10px;
  margin: 4px 0;
}
.search-suggest__sk-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
}
.search-suggest__sk-row .search-suggest__text {
  gap: 2px;
}
.search-suggest__none {
  padding: 16px 10px;
  text-align: center;
}
.search-suggest__none b {
  font-size: 14px;
  color: var(--text);
}
.search-suggest__none p {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text-muted);
}

/* On phones and narrow tablets the header field opens as a row below the
   header. */
@media (max-width: 767px) {
  .site-search-box:not(.site-search-box--home) {
    position: static;
    flex: none;
    min-width: 0;
  }
  .site-search-box:not(.site-search-box--home) .site-search-box__form {
    display: none;
  }
  .site-search-box.site-search-box--open .site-search-box__form {
    position: absolute;
    left: 0;
    right: 0;
    top: 100%;
    z-index: 30;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px var(--page-inset) 12px;
    border-bottom: 1px solid var(--border);
    background: var(--header);
  }
  .site-search-box--open .site-search {
    display: flex;
    width: auto;
    min-height: 44px;
  }
  .site-search-box--open .site-search input {
    font-size: 16px;
  }
  .site-search-box--open .search-suggest {
    position: static;
    width: auto;
    max-width: none;
    max-height: calc(100dvh - 180px);
  }
  .search-suggest__all kbd {
    display: none;
  }
}
/* Phones: the home field's suggestions take its full width. */
@media (max-width: 640px) {
  .site-search-box--home .search-suggest {
    width: 100%;
  }
}
</style>
