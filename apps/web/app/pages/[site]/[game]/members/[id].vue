<script setup lang="ts">
import type { HomePayload } from '@holodori/game-data/model/home';

import type {
  CardsResponse,
  MembersResponse,
  Projected,
} from '~/utils/api-types';

import { memberUrlId } from '~/composables/useCardFilters';
import { formatMonthDay } from '@holodori/og/date-format';
import { useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';
import { isReleased, type MusicItem } from '~/utils/music';

/**
 * A member's page (P1Member): who they are, their official colors and their
 * cards, drawn in the theme the site derives from those colors.
 */
const route = useRoute();
const { game, path, site, t } = useSite();
const d = useCardDetailText();
const m = useMemberText();
const id = computed(() => String(route.params.id));
const lang = computed(() => gameLanguageTags[game.value]);

const baseURL = apiBase();
const { data, error, pending, refresh } = await useAsyncData(
  () => `member-${game.value}-${id.value}`,
  async () => {
    const query = { game: game.value };
    const roster = await $fetch<MembersResponse>('/members', {
      baseURL,
      query,
      retry: 1,
    });
    // Members outside the playable roster have no page: no icon, charm,
    // theme or cards, and the site lists them nowhere.
    const member = roster.members.find(
      (entry) => entry.id === id.value && entry.isPlayable !== false,
    );
    if (!member) throw createError({ statusCode: 404 });
    const theme = roster.themes.find((entry) => entry.id === member.id);
    // The birthday and the cards complete the page; it stands
    // without them, so their failures leave those parts out.
    const [home, list, music] = await Promise.all([
      $fetch<Projected<HomePayload>>('/home', { baseURL, query }).catch(
        () => null,
      ),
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
    const songs = (music?.music ?? [])
      .filter(
        (song) =>
          song.characterIds.includes(member.id) && isReleased(song, now),
      )
      .sort((a, b) => releasedTime(b) - releasedTime(a) || b.order - a.order);
    const birthday = home?.birthdays.find((entry) => entry.id === member.id);
    return {
      birthday: birthday ? { day: birthday.day, month: birthday.month } : null,
      cards: (list?.cards ?? [])
        .filter((card) => card.characterId === member.id)
        .sort((a, b) => b.rarity - a.rarity || b.order - a.order),
      colors: theme
        ? [theme.color1, theme.color2, theme.color3, theme.color4]
        : null,
      groups: roster.groups
        .filter((group) => group.characterIds.includes(member.id))
        .map((group) => group.name),
      icon: member.images?.icon ?? null,
      motif: member.images?.motif ?? null,
      member: {
        assetId: member.assetId,
        id: member.id,
        name: member.name,
      },
      // The other singers of their songs, for the "with …" line.
      singers: Object.fromEntries(
        roster.members
          .filter((entry) =>
            songs.some((song) => song.characterIds.includes(entry.id)),
          )
          .map((entry) => [
            entry.id,
            {
              color: entry.color1 ? `#${entry.color1}` : null,
              iconPath: entry.images?.icon ?? null,
              name: entry.name,
            },
          ]),
      ),
      songs,
      // The names of the members with a theme, to say whose theme the
      // visitor returns to.
      themeNames: Object.fromEntries(
        roster.themes.map((entry) => [entry.id, entry.name]),
      ),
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

const member = computed(() => data.value?.member);
const cards = computed(() => data.value?.cards ?? []);
const asset = useAssetUrl();
const songs = computed(() => data.value?.songs ?? []);
const singers = computed(() =>
  Object.fromEntries(
    Object.entries(data.value?.singers ?? {}).map(([key, entry]) => [
      key,
      { color: entry.color, icon: asset(entry.iconPath), name: entry.name },
    ]),
  ),
);
const songsInList = computed(() => ({
  path: path('/music'),
  query: member.value ? { chr: memberUrlId(member.value.id) } : {},
}));
const avatar = computed(() => asset(data.value?.icon));
/** An icon that failed to load gives way to the initial. */
const avatarBroken = ref(false);
watch(avatar, () => (avatarBroken.value = false));
/** Drawn on the member's color when their icon is missing. */
const initial = computed(() => Array.from(member.value?.name ?? '')[0] ?? '');
const motif = computed(() => asset(data.value?.motif));
const birthday = computed(() => {
  const date = data.value?.birthday;
  if (!date) return null;
  return formatMonthDay(date.month, date.day);
});
const palette = computed(() => {
  const colors = data.value?.colors;
  if (!colors) return [];
  const names = [
    m('palette.main'),
    m('palette.accent1'),
    m('palette.accent2'),
    m('palette.button'),
  ];
  return colors.map((color, index) => ({ color, name: names[index]! }));
});
const inList = computed(() => ({
  path: path('/cards'),
  query: member.value ? { chr: memberUrlId(member.value.id) } : {},
}));

// The page wears the member's theme while it is open, unless the visitor
// turned that off; the layout applies it and returns to theirs afterwards.
const { prefs, update } = usePrefs();
const theme = useTheme();
const assetUrl = useAssetUrl();
const themed = computed(() =>
  data.value?.colors && prefs.value.memberAuto ? data.value.member.id : null,
);
if (themed.value) await theme.load(themed.value);
watch(
  themed,
  async (id) => {
    if (id) await theme.load(id);
    theme.pageMember.value = id;
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  theme.pageMember.value = null;
});

/** The site's own theme is drawn from this member's colors. */
const siteThemeMember = 'chr-00015';
/** Offered while the page shows a theme that is not the visitor's own. */
const banner = computed(() => {
  const id = themed.value;
  const own = prefs.value.theme?.id ?? siteThemeMember;
  if (!id || theme.member.value !== id || id === own) return null;
  return {
    icon: avatar.value,
    name: data.value!.member.name,
    own: data.value!.themeNames[own] ?? null,
  };
});
function keepTheme() {
  const current = data.value;
  if (!current) return;
  update({
    theme: {
      icon: current.icon,
      id: current.member.id,
    },
  });
}
function stopAuto() {
  update({ memberAuto: false });
}
/** Offered instead once the visitor turned the automatic theme off. */
const resumable = computed(() => {
  const own = prefs.value.theme?.id ?? siteThemeMember;
  return Boolean(
    data.value?.colors &&
    !prefs.value.memberAuto &&
    data.value.member.id !== own,
  );
});
function resumeAuto() {
  update({ memberAuto: true });
}

// The preview: the member's generation and card count, drawn on their
// color (P1SharePreview).
const preview = useShareText();
useShareMeta(() => {
  const value = member.value;
  if (!value)
    return error.value
      ? {
          noindex: notFound.value,
          title: d(notFound.value ? 'notFound.title' : 'error.title'),
          url: notFound.value ? null : undefined,
        }
      : {};
  const lead = [
    ...(data.value?.groups.slice(0, 1) ?? []),
    preview('member.cards', { n: cards.value.length }),
  ].join(preview('separator'));
  return {
    description: preview('member.description', { lead, member: value.name }),
    image: {
      alt: value.name,
      image: {
        game: game.value,
        id: value.id,
        kind: 'member',
        site: site.value,
      },
    },
    title: value.name,
  };
});
</script>

<template>
  <div class="page-stack member-page">
    <template v-if="waiting">
      <nav class="breadcrumb" :aria-label="d('breadcrumb.label')">
        <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
        <NuxtLink :to="path('/members')">{{ t('nav.members') }}</NuxtLink> /
        <span
          class="sk member-page__sk-crumb"
          :class="{ 'is-hidden': !loading.view.value.skeleton }"
          aria-hidden="true"
        />
      </nav>
      <LoadingState :shown="loading.view.value.skeleton">
        <section class="member-hero">
          <div class="member-hero__body">
            <span class="sk member-page__sk-avatar" />
            <div class="member-hero__text">
              <span
                class="sk"
                style="width: 80px; height: 12px; margin: 6px 0"
              />
              <span class="sk member-page__sk-name" />
              <dl>
                <div>
                  <span
                    class="sk"
                    style="width: 72px; height: 34px; margin: 4px 0"
                  />
                </div>
                <div>
                  <span
                    class="sk"
                    style="width: 48px; height: 34px; margin: 4px 0"
                  />
                </div>
              </dl>
            </div>
          </div>
        </section>
        <section class="member-cards">
          <div class="member-cards__head">
            <h2>
              {{ m('cards.label') }}<span class="sk member-page__sk-count" />
            </h2>
          </div>
          <div class="member-cards__grid">
            <CardTileSkeleton v-for="n in 4" :key="n" />
          </div>
        </section>
      </LoadingState>
    </template>
    <CardDetailState
      v-else-if="failed || error || !member"
      :kind="notFound ? 'notFound' : 'error'"
      @retry="loading.retry(refresh)"
    />
    <template v-else>
      <div v-if="banner" class="member-banner">
        <img
          v-if="banner.icon"
          :src="banner.icon"
          alt=""
          width="32"
          height="32"
        />
        <p>
          {{ m('banner.before') }}<b :lang="lang">{{ banner.name }}</b
          >{{ m('banner.after') }}
          <template v-if="banner.own"
            >{{ m('banner.returnBefore')
            }}<span :lang="lang">{{ banner.own }}</span
            >{{ m('banner.returnAfter') }}</template
          >
        </p>
        <div class="member-banner__actions">
          <button
            type="button"
            class="hd-btn hd-btn--primary"
            @click="keepTheme"
          >
            {{ m('banner.keep') }}
          </button>
          <button type="button" class="member-banner__quiet" @click="stopAuto">
            {{ m('banner.stop') }}
          </button>
        </div>
      </div>
      <div v-else-if="resumable" class="member-banner member-banner--quiet">
        <p>{{ m('banner.off') }}</p>
        <div class="member-banner__actions">
          <button
            type="button"
            class="member-banner__quiet"
            @click="resumeAuto"
          >
            {{ m('banner.resume') }}
          </button>
        </div>
      </div>
      <nav class="breadcrumb" :aria-label="d('breadcrumb.label')">
        <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
        <NuxtLink :to="path('/members')">{{ t('nav.members') }}</NuxtLink> /
        <span :lang="lang">{{ member.name }}</span>
      </nav>

      <section class="member-hero">
        <div class="member-hero__decor" aria-hidden="true">
          <span class="member-hero__panel" />
          <img
            v-if="motif"
            :src="motif"
            alt=""
            class="member-hero__motif"
            draggable="false"
          />
        </div>
        <div class="member-hero__body">
          <img
            v-if="avatar && !avatarBroken"
            v-img-error="() => (avatarBroken = true)"
            :src="avatar"
            alt=""
            width="128"
            height="128"
            class="member-hero__avatar"
          />
          <span
            v-else
            class="member-hero__avatar member-hero__avatar--blank"
            aria-hidden="true"
            >{{ initial }}</span
          >
          <div class="member-hero__text">
            <span
              v-if="data?.groups.length"
              class="member-hero__groups"
              :lang="lang"
              >{{ data.groups.join(' · ') }}</span
            >
            <h1 :lang="lang">{{ member.name }}</h1>
            <dl>
              <div v-if="birthday">
                <dt>{{ m('birthday.label') }}</dt>
                <dd>{{ birthday }}</dd>
              </div>
              <div>
                <dt>{{ m('cards.label') }}</dt>
                <dd>{{ m('cards.count', { n: cards.length }) }}</dd>
              </div>
              <div v-if="songs.length">
                <dt>{{ m('songs.label') }}</dt>
                <dd>{{ m('songs.count', { n: songs.length }) }}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <div class="member-page__columns">
        <div class="member-page__main">
          <section class="member-cards">
            <div class="member-cards__head">
              <h2>{{ m('cards.title', { n: cards.length }) }}</h2>
              <NuxtLink v-if="cards.length" :to="inList"
                >{{ m('cards.inList') }}<LinkArrow
              /></NuxtLink>
            </div>
            <div v-if="cards.length" class="member-cards__grid">
              <CardTile v-for="card in cards" :key="card.id" :card="card" />
            </div>
            <p v-else class="member-cards__empty">{{ m('cards.empty') }}</p>
          </section>
          <section v-if="songs.length" class="member-songs">
            <div class="member-cards__head">
              <h2>{{ m('songs.title', { n: songs.length }) }}</h2>
              <NuxtLink :to="songsInList"
                >{{ m('songs.inList') }}<LinkArrow
              /></NuxtLink>
            </div>
            <MusicTrackTable
              :highlight-character-id="member.id"
              :members="singers"
              :songs="songs"
            />
          </section>
        </div>
        <aside v-if="palette.length" class="member-palette">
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
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.member-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 10px 16px;
  border-radius: 12px;
  background: var(--brand-subtle);
  color: var(--text);
  font-size: 14px;
  line-height: 22px;
}
.member-banner--quiet {
  background: var(--surface-sunken);
  color: var(--text-muted);
}
.member-banner img {
  flex: none;
  border-radius: 999px;
}
.member-banner p {
  flex: 1 1 280px;
  min-width: 0;
  margin: 0;
}
.member-banner__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.member-banner__actions .hd-btn {
  min-height: 36px;
  font-size: 13px;
}
.member-banner__quiet {
  min-height: 36px;
  padding: 0 12px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-brand);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
@media (hover: hover) {
  .member-banner__quiet:hover {
    background: var(--brand-muted);
    color: var(--text);
  }
}

.member-page {
  gap: 28px;
}
.breadcrumb {
  font-size: 13px;
  color: var(--text-muted);
}

.member-page__sk-crumb {
  display: inline-block;
  width: 80px;
  height: 12px;
  vertical-align: middle;
}
.member-page__sk-avatar {
  flex: none;
  width: 128px;
  height: 128px;
  border-radius: 999px;
  box-shadow:
    0 0 0 4px var(--surface),
    0 0 0 5px var(--border);
}
.member-page__sk-name {
  width: min(220px, 100%);
  height: 32px;
  margin: 8px 0;
}
.member-page__sk-count {
  display: inline-block;
  width: 40px;
  height: 18px;
  margin-left: 10px;
  vertical-align: -2px;
}
.member-hero {
  position: relative;
  padding: 32px 40px;
  border: 1px solid var(--border);
  border-radius: 24px;
  background: var(--surface);
}
.member-hero__decor {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 24px;
}
/* The member's main color, cut on a slant, with their charm on it. */
.member-hero__panel {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 38%;
  background: var(--decor-brand);
  clip-path: polygon(22% 0, 100% 0, 100% 100%, 0 100%);
}
.member-hero__motif {
  position: absolute;
  right: 72px;
  top: 50%;
  width: 176px;
  height: 176px;
  transform: translateY(-50%) rotate(8deg);
  object-fit: contain;
}
.member-hero__body {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 28px;
}
.member-hero__avatar {
  flex: none;
  display: block;
  width: 128px;
  height: 128px;
  border-radius: 999px;
  background: var(--decor-brand);
  object-fit: cover;
  box-shadow:
    0 0 0 4px var(--surface),
    0 0 0 5px var(--border);
}
.member-hero__avatar--blank {
  display: grid;
  place-items: center;
  /* fixed-colour: white initial on the member's colour. */
  color: #fff;
  font-size: 52px;
  line-height: 1;
  font-weight: 700;
  text-shadow: 0 1px 3px rgb(0 0 0 / 30%);
}
.member-hero__text {
  flex: 1 1 320px;
  min-width: 0;
  max-width: 560px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.member-hero__groups {
  font-size: 14px;
  color: var(--text-muted);
}
.member-hero h1 {
  margin: 0;
  font-size: 40px;
  line-height: 48px;
  overflow-wrap: anywhere;
}
.member-hero dl {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
  margin: 4px 0 0;
}
.member-hero dl div {
  display: flex;
  flex-direction: column;
}
.member-hero dt {
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.member-hero dd {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 700;
}

.member-page__columns {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 28px;
}
.member-page__main {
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

.member-palette {
  flex: 1 1 320px;
  min-width: 0;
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

/* Phones: the colored panel moves behind the top of the card, so the name
   keeps the full width. */
@media (max-width: 640px) {
  .member-hero {
    padding: 24px 20px;
  }
  .member-hero__panel {
    left: 0;
    width: auto;
    bottom: auto;
    height: 88px;
    clip-path: none;
  }
  .member-hero__motif {
    right: 12px;
    top: 8px;
    width: 96px;
    height: 96px;
    transform: rotate(8deg);
  }
  .member-hero__avatar {
    width: 96px;
    height: 96px;
  }
  .member-hero__avatar--blank {
    font-size: 40px;
  }
  .member-page__sk-avatar {
    width: 96px;
    height: 96px;
  }
  .member-hero h1 {
    font-size: 30px;
    line-height: 38px;
  }
}
</style>
