<script setup lang="ts">
import type { HomePayload } from '@holodori/game-data/model/home';

import {
  homeNewSongs,
  upcomingBirthdays,
} from '@holodori/game-data/model/home';
import { Cake } from '@lucide/vue';

import type { MusicTileMember } from '~/components/MusicTile.vue';
import type { MembersResponse, Projected } from '~/utils/api-types';
import type { MessageKey } from '@holodori/og/messages';

import { attributeKeys } from '~/composables/useCardFilters';
import { formatMonthDay } from '@holodori/og/date-format';
import { gameLanguageTags } from '~/utils/locales';

/** The fields of the roster the home page uses. */
interface HomeRoster {
  members: (Pick<
    MembersResponse['members'][number],
    'color1' | 'id' | 'isPlayable' | 'name' | 'shortName'
  > & { images: { icon: null | string } })[];
}

const { game, path, t } = useSite();
const h = useHomeText();
const lang = computed(() => gameLanguageTags[game.value]);
const preview = useShareText();
useShareMeta(({ counts }) => ({
  description: counts
    ? preview('home.description', { cards: counts.cards })
    : null,
  title: t('home.lead'),
}));

// Both requests start at once; the server waits for the pair, not one after
// the other.
const homeRequest = useApi<Projected<HomePayload>>(
  () => `home-${game.value}`,
  '/home',
  () => ({ game: game.value }),
);
// The roster: the song cards' singers, and the playable members. Members
// outside the playable roster have a birthday but no page, icon or cards, so
// the site leaves them out; without the roster no birthday shows. The short
// names give an avatar that fails to load its letter. Only these fields go
// into the page (the whole roster, with its themes, is most of the page's
// size), so it has its own key rather than the lists' `members-{game}`.
const rosterRequest = useApi<MembersResponse, HomeRoster>(
  () => `home-roster-${game.value}`,
  '/members',
  () => ({ game: game.value }),
  (response) => ({
    members: response.members.map((member) => ({
      color1: member.color1,
      id: member.id,
      images: { icon: member.images?.icon ?? null },
      isPlayable: member.isPlayable,
      name: member.name,
      shortName: member.shortName,
    })),
  }),
);
const [{ data, error, pending, refresh }, { data: roster }] = await Promise.all(
  [homeRequest, rosterRequest],
);
const playable = computed(() =>
  roster.value
    ? Object.fromEntries(
        roster.value.members
          .filter((member) => member.isPlayable)
          .map((member) => [member.id, member.shortName || member.name]),
      )
    : undefined,
);
const singers = computed(
  () =>
    new Map<string, MusicTileMember>(
      (roster.value?.members ?? []).map((member) => [
        member.id,
        {
          color: member.color1 ? `#${member.color1}` : undefined,
          icon: member.images?.icon ?? null,
          name: member.name,
        },
      ]),
    ),
);
const loading = useLoading(() => pending.value && !data.value);
const skeleton = computed(() => loading.view.value.skeleton || !data.value);
const failed = computed(
  () =>
    Boolean(error.value && !data.value) ||
    (loading.view.value.timedOut && pending.value && !data.value),
);
if (import.meta.server && error.value) {
  const event = useRequestEvent();
  if (event) setResponseStatus(event, 503);
}

// --- Search: the site search (P2Home 1); quick links filter the card list ---
const cards = computed(() => path('/cards'));
const quick = computed(() => [
  { label: h('quick.rarity5'), query: { rarity: '5' } },
  ...Object.entries(attributeKeys).map(([type, key]) => ({
    label: t(`attr.${type}` as MessageKey),
    query: { attr: key },
  })),
]);

// --- New cards ---
/** "{date} 上架・2 張": the time goes in by `<SiteTime>`, in the reader's zone. */
const newNote = computed(() => {
  const batch = data.value?.newCards;
  if (!batch) return null;
  const n = batch.cards.length;
  return batch.addedAt
    ? { at: batch.addedAt, text: h('new.added', { date: '{date}', n }) }
    : { at: null, text: h('new.count', { n }) };
});

// --- New songs: those opened within 7 days, or the latest day's (P2Home 7) ---
// Read once per render pass; NEW and opening only need the minute.
const now = useState('home-now', () => Date.now());
onMounted(() => (now.value = Date.now()));
const newSongs = computed(() =>
  homeNewSongs(data.value?.newSongs ?? [], now.value),
);
/** "7 天內開放・2 首", or "{date} 開放・2 首" for the latest day's songs. */
const songsNote = computed(() => {
  const { openedAt, songs } = newSongs.value;
  return openedAt
    ? {
        at: openedAt,
        text: h('songs.opened', { date: '{date}', n: songs.length }),
      }
    : { at: undefined, text: h('songs.recent', { n: songs.length }) };
});

// --- Birthdays within a month, counted from the visitor's today ---
/** A calendar date in a time zone, or in the browser's own without one. */
function calendarDate(timeZone?: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone }).formatToParts(
    new Date(),
  );
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value);
  return { day: part('day'), month: part('month'), year: part('year') };
}
// The server cannot know the visitor's time zone, so it draws the list for
// today in Japan, where the game's days turn; the browser then moves it to
// its own day, which differs only around midnight.
const today = useState('home-today', () => calendarDate('Asia/Tokyo'));
onMounted(() => {
  const local = calendarDate();
  if (
    local.day !== today.value.day ||
    local.month !== today.value.month ||
    local.year !== today.value.year
  )
    today.value = local;
});
const asset = useAssetUrl();
/** Birthday avatars that failed to load show the short name's first letter. */
const broken = reactive(new Set<string>());
const birthdays = computed(() =>
  upcomingBirthdays(
    (data.value?.birthdays ?? []).filter(
      (member) => playable.value?.[member.id] !== undefined,
    ),
    today.value,
  ).map((member) => ({
    ...member,
    color: member.color1 ? `#${member.color1}` : undefined,
    date: formatMonthDay(member.month, member.day),
    icon: asset(member.images?.icon),
    initial: Array.from(playable.value?.[member.id] ?? member.name)[0] ?? '',
    when: h('birthdays.left', { n: member.daysLeft }),
  })),
);
</script>

<template>
  <ErrorState v-if="failed" @retry="loading.retry(refresh)" />
  <div v-else class="page-stack page-stack--sections home">
    <section
      class="home-search"
      :class="{ 'is-waiting': loading.view.value.skeleton }"
      :aria-label="h('search.label')"
    >
      <h1 class="hd-sr">{{ t('home.lead') }}</h1>
      <SiteSearch variant="home" :placeholder="h('search.placeholder')" />
      <nav class="home-search__quick" :aria-label="h('quick.label')">
        <NuxtLink
          v-for="item in quick"
          :key="item.label"
          :to="{ path: cards, query: item.query }"
          >{{ item.label }}</NuxtLink
        >
      </nav>
    </section>

    <LoadingState v-if="skeleton" :shown="loading.view.value.skeleton">
      <HomeCardRow :title="h('new.title')" note="" :cards="null" />
      <HomeSongRow :songs="null" :members="singers" :now="now" />
    </LoadingState>
    <HomeCardRow
      v-else-if="data?.newCards.cards.length"
      :title="h('new.title')"
      :note="newNote?.text ?? ''"
      :note-at="newNote?.at ?? undefined"
      :cards="data.newCards.cards"
    />

    <HomeSongRow
      v-if="!skeleton && newSongs.songs.length"
      :songs="newSongs.songs"
      :note="songsNote.text"
      :note-at="songsNote.at"
      :members="singers"
      :now="now"
    />

    <section
      v-if="!skeleton && birthdays.length"
      class="home-birthdays"
      aria-labelledby="home-birthdays"
    >
      <h2 id="home-birthdays">
        {{ h('birthdays.title')
        }}<span class="home-birthdays__range">{{ h('birthdays.range') }}</span>
      </h2>
      <ul>
        <li v-for="member in birthdays" :key="member.id">
          <NuxtLink
            :to="path(`/members/${member.id}`)"
            class="home-birthdays__item"
            :class="{ 'is-today': member.daysLeft === 0 }"
          >
            <img
              v-if="member.icon && !broken.has(member.id)"
              v-img-error="() => broken.add(member.id)"
              :src="member.icon"
              alt=""
              width="48"
              height="48"
              loading="lazy"
              decoding="async"
              class="home-birthdays__avatar"
              :style="{ '--ring': member.color }"
            />
            <span
              v-else
              class="home-birthdays__avatar home-birthdays__avatar--blank"
              :style="{ '--ring': member.color }"
              aria-hidden="true"
              >{{ member.initial }}</span
            >
            <span class="home-birthdays__text">
              <b :lang="lang">{{ member.name }}</b>
              <span class="home-birthdays__when">
                <span class="home-birthdays__date">{{ member.date }}</span>
                <span
                  v-if="member.daysLeft === 0"
                  class="home-birthdays__today"
                >
                  <Cake :size="14" aria-hidden="true" />{{
                    h('birthdays.today')
                  }}
                </span>
                <span v-else class="home-birthdays__left">{{
                  member.when
                }}</span>
              </span>
            </span>
          </NuxtLink>
        </li>
      </ul>
    </section>

    <section v-if="!skeleton" class="home-about" aria-labelledby="home-about">
      <h2 id="home-about">{{ h('about.title') }}</h2>
      <p>{{ h('about.body') }}</p>
      <nav aria-labelledby="home-about">
        <NuxtLink :to="path('/about')">{{ t('footer.about') }}</NuxtLink>
        <NuxtLink :to="path('/privacy')">{{ t('footer.privacy') }}</NuxtLink>
      </nav>
    </section>
  </div>
</template>

<style scoped>
.home-search {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 760px;
}
.home-search__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.home-search__quick a {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
}
@media (hover: hover) {
  .home-search__quick a:hover {
    background: var(--brand-subtle);
    border-color: var(--brand-muted);
    color: var(--text-brand);
  }
}
.home-search__quick a:focus-visible,
.home-birthdays {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.home-birthdays h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.home-birthdays__range {
  margin-left: 10px;
  font-size: 14px;
  font-weight: 400;
  color: var(--text-muted);
}
.home-birthdays ul {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.home-birthdays__item {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  height: 100%;
  padding: 12px 16px 12px 14px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  text-decoration: none;
}
@media (hover: hover) {
  .home-birthdays__item:hover {
    background: var(--surface-raised);
    color: var(--text);
  }
}
.home-birthdays__item:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
/* The birthday itself (P1HomeStates 1). */
.home-birthdays__item.is-today {
  border-color: var(--action);
  background: var(--brand-subtle);
}
.home-birthdays__avatar {
  display: block;
  flex: none;
  width: 48px;
  height: 48px;
  border-radius: 99px;
  background: var(--ring, var(--decor-brand));
  /* fixed-colour: a white ring around the member's colour, as designed in
     light and dark. */
  box-shadow:
    0 0 0 2px #ffffff,
    0 0 0 4px var(--ring, var(--decor-brand));
  object-fit: cover;
}
/* An icon that failed to load: the member's color and the first letter of
   their short name. */
.home-birthdays__avatar--blank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* fixed-colour: a white initial on the member's colour. */
  color: #ffffff;
  font-size: 18px;
  font-weight: 700;
  line-height: 1;
  text-shadow: 0 1px 2px rgb(0 0 0 / 30%);
}
.home-birthdays__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.home-birthdays__text b {
  font-size: 15px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.home-birthdays__when {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}
.home-birthdays__date {
  font-size: 14px;
  font-weight: 500;
}
.home-birthdays__left {
  font-size: 13px;
  color: var(--text-muted);
}
.home-birthdays__today {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  border-radius: 99px;
  background: var(--action);
  color: var(--on-action);
  font-size: 12px;
  font-weight: 700;
}
/* What the site is, with the way to the privacy policy (P2Home 8). */
.home-about {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 20px 24px;
  border-radius: 16px;
  background: var(--surface-sunken);
}
.home-about h2 {
  margin: 0;
  font-size: 18px;
  line-height: 26px;
}
.home-about p {
  margin: 0;
  font-size: 14px;
  line-height: 24px;
}
.home-about nav {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  font-size: 14px;
  line-height: 28px;
}
</style>
