<script setup lang="ts">
import type { MemberProfilePayload } from '@holodori/game-data/model/member-pages';

import type { MembersResponse, Projected } from '~/utils/api-types';

import { useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';
import { readMemberPart } from '~/utils/member-page';
import { isReleased } from '~/utils/music';

/**
 * A member's page (P2Member): who they are, drawn in the theme the site
 * derives from their official colors, over three pages of their own: 資料
 * (`[id]/index.vue`), 語音與音樂 (`voices`) and 圖片 (`pictures`).
 */
const route = useRoute();
const { game, path, site, t } = useSite();
const d = useCardDetailText();
const m = useMemberText();
const id = computed(() => String(route.params.id));
const lang = computed(() => gameLanguageTags[game.value]);

/** The member is the same on every tab: the page keeps its place. */
definePageMeta({
  scrollToTop: (to, from) =>
    !('id' in to.params) ||
    !('id' in from.params) ||
    to.params.id !== from.params.id ||
    to.params.site !== from.params.site ||
    to.params.game !== from.params.game,
});

const baseURL = apiBase();
const { data, error, pending, refresh } = await useAsyncData(
  () => `member-${game.value}-${id.value}`,
  async () => {
    const query = { game: game.value };
    const [roster, profile] = await Promise.all([
      $fetch<MembersResponse>('/members', { baseURL, query, retry: 1 }),
      // The introduction and the counts complete the page; it stands without
      // them, so their failure leaves those parts out.
      readMemberPart<Projected<MemberProfilePayload>>(id.value, 'profile', {
        baseURL,
        query,
      }).catch(() => null),
    ]);
    // Members outside the playable roster have no page: no icon, charm,
    // theme or cards, and the site lists them nowhere.
    const member = roster.members.find(
      (entry) => entry.id === id.value && entry.isPlayable !== false,
    );
    if (!member) throw createError({ statusCode: 404 });
    const theme = roster.themes.find((entry) => entry.id === member.id);
    return {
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
      profile,
      // The other singers of their songs, for the "with …" line.
      singers: Object.fromEntries(
        roster.members
          .filter((entry) => entry.isPlayable !== false)
          .map((entry) => [
            entry.id,
            {
              color: entry.color1 ? `#${entry.color1}` : null,
              iconPath: entry.images?.icon ?? null,
              name: entry.name,
            },
          ]),
      ),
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
const asset = useAssetUrl();
const comment = computed(() => data.value?.profile?.comment ?? null);
/** Counted in the header; a song counts once it is open. */
const counts = computed(() => {
  const profile = data.value?.profile;
  if (!profile) return null;
  const now = Date.now();
  return {
    cards: profile.cards,
    songs: profile.songs.filter((song) => isReleased(song, now)).length,
  };
});
/** What the page under the open tab gets. */
const tab = computed(() => ({
  colors: data.value?.colors ?? null,
  member: data.value ? { icon: data.value.icon, ...data.value.member } : null,
  memberId: id.value,
  profile: data.value?.profile ?? null,
  singers: data.value?.singers ?? {},
}));
const avatar = computed(() => asset(data.value?.icon));
/** An icon that failed to load gives way to the initial. */
const avatarBroken = ref(false);
watch(avatar, () => (avatarBroken.value = false));
/** Drawn on the member's color when their icon is missing. */
const initial = computed(() => Array.from(member.value?.name ?? '')[0] ?? '');
const motif = computed(() => asset(data.value?.motif));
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
    ...(counts.value
      ? [preview('member.cards', { n: counts.value.cards })]
      : []),
  ].join(preview('separator'));
  const named = { member: value.name };
  const part = /\/(pictures|voices)\/?$/.exec(route.path)?.[1] as
    'pictures' | 'voices' | undefined;
  return {
    description: part
      ? m(`${part}.description`, named)
      : preview('member.description', { lead, ...named }),
    image: {
      alt: value.name,
      image: {
        game: game.value,
        id: value.id,
        kind: 'member',
        site: site.value,
      },
    },
    title: part ? m(`tabs.${part}.title`, named) : value.name,
  };
});
</script>

<template>
  <div class="page-stack member-page">
    <CardDetailState
      v-if="failed || (!waiting && (error || !member))"
      :kind="notFound ? 'notFound' : 'error'"
      @retry="loading.retry(refresh)"
    />
    <template v-else>
      <template v-if="waiting || !member">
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
                <span
                  class="sk"
                  style="width: min(260px, 100%); height: 14px; margin: 5px 0"
                />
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
        </LoadingState>
      </template>
      <template v-else>
        <div v-if="banner" class="member-banner">
          <img
            v-if="banner.icon"
            :src="banner.icon"
            alt=""
            class="pic pic--disc"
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
            <button
              type="button"
              class="member-banner__quiet"
              @click="stopAuto"
            >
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
              class="member-hero__motif pic pic--disc"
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
              class="member-hero__avatar pic pic--tint"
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
              <p v-if="comment" :lang="lang">{{ comment }}</p>
              <dl v-if="counts">
                <div>
                  <dt>{{ m('cards.label') }}</dt>
                  <dd>{{ m('cards.count', { n: counts.cards }) }}</dd>
                </div>
                <div v-if="counts.songs">
                  <dt>{{ m('songs.label') }}</dt>
                  <dd>{{ m('songs.count', { n: counts.songs }) }}</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </template>
      <MemberTabs :member-id="id" :name="member?.name ?? ''" />
      <!-- Drawn while the member loads too, so both load side by side. -->
      <NuxtPage v-bind="tab" />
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
  /* fixed-colour: a light disc on the member's colour while it loads. */
  --pic-hint: linear-gradient(
    90deg,
    #ffffff59 0%,
    #ffffff99 40%,
    #ffffff59 80%
  );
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
.member-hero p {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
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
