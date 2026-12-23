<script setup lang="ts">
import type { MembersResponse } from '~/utils/api-types';

import { useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';

/**
 * The member list: every group in the game's order with its playable
 * members, each linking to the member's page. A member in two groups shows in
 * both. Members outside the playable roster have no page and are left out.
 */
const { game, path, site, t } = useSite();
const lang = computed(() => gameLanguageTags[game.value]);
const asset = useAssetUrl();
/** Members whose icon failed to load show their initial instead. */
const broken = reactive(new Set<string>());
/** Charms that failed to load are left out. */
const brokenMotif = reactive(new Set<string>());
const baseURL = apiBase();

// Not `members-…`: the card pages keep the whole roster under that key.
const { data, error, pending, refresh } = await useAsyncData(
  () => `member-list-${game.value}`,
  async () => {
    const roster = await $fetch<MembersResponse>('/members', {
      baseURL,
      query: { game: game.value },
      retry: 1,
    });
    const byId = new Map(roster.members.map((member) => [member.id, member]));
    return [...roster.groups]
      .sort((a, b) => a.order - b.order)
      .map((group) => ({
        id: group.id,
        members: group.characterIds
          .map((id) => byId.get(id))
          .filter((member) => member !== undefined)
          .filter((member) => member.isPlayable !== false)
          .sort((a, b) => a.order - b.order)
          .map((member) => ({
            color: member.color1 ? `#${member.color1}` : null,
            icon: member.images?.icon ?? null,
            id: member.id,
            initial: Array.from(member.shortName || member.name)[0] ?? '',
            motif: member.images?.motif ?? null,
            name: member.name,
          })),
        name: group.name,
      }))
      .filter((group) => group.members.length > 0);
  },
  // Lazy: a page opened in the browser draws at once and waits with its
  // skeleton; the server still renders it with its data.
  { lazy: true, watch: [game] },
);
const preview = useShareText();
useShareMeta(() => {
  // The members, each once, though some are in two groups.
  const members = new Set(
    (data.value ?? []).flatMap((group) => group.members.map((m) => m.id)),
  );
  return {
    description:
      members.size > 0
        ? preview('members.description', { members: members.size })
        : null,
    // The members' icons around the count (P1OgMembers).
    image: {
      alt: t('nav.members'),
      image: { game: game.value, kind: 'members', site: site.value },
    },
    title: t('nav.members'),
  };
});
const loading = useLoading(() => pending.value && !data.value);
const failed = computed(
  () =>
    Boolean(error.value && !data.value) ||
    (loading.view.value.timedOut && pending.value && !data.value),
);
const groups = computed(() => data.value ?? []);
/** Groups and members per group in the skeleton (P1LoadingMembers). */
const skeletonGroups = [5, 4, 3, 4, 4, 3];
/** A member's color, faded from the top of their tile (P1Members 2). */
const tileBackground = (color: null | string) =>
  color ? `linear-gradient(180deg, ${color}38 0, ${color}14 100%)` : undefined;

if (import.meta.server && error.value) {
  const event = useRequestEvent();
  if (event) setResponseStatus(event, 503);
}
</script>

<template>
  <div class="page-stack members-page">
    <CardDetailState
      v-if="failed"
      kind="error"
      @retry="loading.retry(refresh)"
    />
    <template v-else>
      <header>
        <nav class="breadcrumb" :aria-label="t('nav.main')">
          <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
          {{ t('nav.members') }}
        </nav>
        <h1 class="page-title">{{ t('nav.members') }}</h1>
      </header>
      <LoadingState
        v-if="loading.view.value.skeleton || !data"
        :shown="loading.view.value.skeleton"
      >
        <div class="members-wall">
          <section
            v-for="(size, index) in skeletonGroups"
            :key="index"
            class="members-group"
          >
            <div class="members-group__sk-head">
              <span class="sk members-group__sk-title" />
            </div>
            <div class="members-group__rule is-waiting" />
            <ul>
              <li v-for="n in size" :key="n">
                <div class="members-group__link is-waiting">
                  <span class="sk members-group__sk-avatar" />
                  <span class="members-group__sk-line">
                    <span class="sk members-group__sk-name" />
                  </span>
                </div>
              </li>
            </ul>
          </section>
        </div>
      </LoadingState>
      <div v-else class="members-wall">
        <section
          v-for="group in groups"
          :key="group.id"
          class="members-group"
          :aria-labelledby="`members-${group.id}`"
        >
          <h2 :id="`members-${group.id}`">
            <span :lang="lang">{{ group.name }}</span><span
              class="members-group__count"
              >{{ t('members.count', { n: group.members.length }) }}</span
            >
          </h2>
          <div class="members-group__rule" aria-hidden="true" />
          <ul>
            <li v-for="member in group.members" :key="member.id">
              <NuxtLink
                :to="path(`/members/${encodeURIComponent(member.id)}`)"
                class="members-group__link"
                :style="{
                  '--ring': member.color ?? undefined,
                  background: tileBackground(member.color),
                }"
              >
                <span class="members-group__avatar">
                  <img
                    v-if="member.icon && !broken.has(member.id)"
                    v-img-error="() => broken.add(member.id)"
                    :src="asset(member.icon) ?? undefined"
                    alt=""
                    width="92"
                    height="92"
                    loading="lazy"
                    decoding="async"
                    class="members-group__icon pic pic--tint"
                  />
                  <span
                    v-else
                    class="members-group__icon members-group__blank"
                    aria-hidden="true"
                    >{{ member.initial }}</span
                  >
                  <img
                    v-if="member.motif && !brokenMotif.has(member.id)"
                    v-img-error="() => brokenMotif.add(member.id)"
                    :src="asset(member.motif) ?? undefined"
                    alt=""
                    width="40"
                    height="40"
                    loading="lazy"
                    decoding="async"
                    class="members-group__motif pic pic--disc"
                  />
                </span>
                <span class="members-group__name" :lang="lang">{{
                  member.name
                }}</span>
              </NuxtLink>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* Groups follow one another in lines, as many to a line as fit (P1Members
   1). */
.members-wall {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 28px 32px;
}
.members-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.members-group h2 {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font-size: 17px;
  line-height: 24px;
}
.members-group__count {
  /* Its own line height would make the heading taller than the
     skeleton's. */
  font-size: 12px;
  line-height: 16px;
  font-weight: 400;
  color: var(--text-muted);
}
.members-group__rule {
  height: 3px;
  border-radius: 99px;
  background: linear-gradient(
    90deg,
    var(--action),
    color-mix(in srgb, var(--action) 0%, transparent)
  );
}
.members-group__rule.is-waiting {
  background: var(--skeleton);
}
/* A group's tiles stretch to the tallest in it: a two-line name makes its
   own group taller, never another (P1Members 2). */
.members-group ul {
  display: flex;
  align-items: stretch;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.members-group li {
  display: flex;
}
.members-group__link {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 128px;
  padding: 14px 8px 12px;
  border-radius: 16px;
  color: var(--text);
  text-decoration: none;
  transition:
    transform 0.15s,
    box-shadow 0.15s;
}
@media (hover: hover) {
  .members-group__link:not(.is-waiting):hover {
    transform: translateY(-2px);
    /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
    box-shadow: 0 4px 12px rgb(0 0 0 / 12%);
    color: var(--text);
  }
}
.members-group__link:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.members-group__link.is-waiting {
  background: color-mix(in srgb, var(--surface-sunken) 33%, transparent);
}
.members-group__avatar {
  position: relative;
  flex: none;
  width: 92px;
  height: 92px;
}
.members-group__icon {
  display: block;
  width: 92px;
  height: 92px;
  border-radius: 99px;
  background: var(--ring, var(--decor-brand));
  /* fixed-colour: a white ring around the member's colour, as designed in
     light and dark. */
  box-shadow:
    0 0 0 3px #ffffff,
    0 0 0 6px var(--ring, var(--decor-brand));
  object-fit: cover;
}
/* An icon that failed to load: the member's color and the first letter of
   their short name (P1MembersStates 1). */
.members-group__blank {
  display: grid;
  place-items: center;
  /* fixed-colour: a white initial on the member's colour. */
  color: #ffffff;
  font-size: 32px;
  font-weight: 700;
  line-height: 1;
  text-shadow: 0 1px 2px rgb(0 0 0 / 30%);
}
.members-group__motif {
  position: absolute;
  right: -14px;
  bottom: -8px;
  width: 40px;
  height: 40px;
  transform: rotate(10deg);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  filter: drop-shadow(0 1px 2px rgb(0 0 0 / 20%));
}
.members-group__name {
  display: -webkit-box;
  overflow: hidden;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  text-align: center;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.members-group__sk-head {
  display: flex;
  align-items: center;
  min-height: 24px;
}
.members-group__sk-title {
  width: 72px;
  height: 18px;
}
.members-group__sk-avatar {
  flex: none;
  width: 92px;
  height: 92px;
  border-radius: 999px;
}
.members-group__sk-line {
  display: block;
  padding: 2px 0;
}
.members-group__sk-name {
  width: 64px;
  height: 14px;
}
/* Phones: each group takes the width, three tiles to a row; each row lines
   up on its own. */
@media (max-width: 640px) {
  .members-group {
    width: 100%;
  }
  .members-group ul {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .members-group__link {
    flex: 1 1 auto;
    width: auto;
  }
}
@media (prefers-reduced-motion: reduce) {
  .members-group__link {
    transition: none;
  }
}
</style>
