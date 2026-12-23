<script setup lang="ts">
import type { MemberProfilePayload } from '@holodori/game-data/model/member-pages';

import { formatMonthDay } from '@holodori/og/date-format';
import { ExternalLink } from '@lucide/vue';

import type { Projected } from '~/utils/api-types';

import { gameLanguageTags } from '~/utils/locales';

/** 個人介紹 (P8Member 3): the member as the game introduces them. */
const props = defineProps<{ profile: Projected<MemberProfilePayload> }>();
const { game } = useSite();
const m = useMemberText();
const lang = computed(() => gameLanguageTags[game.value]);
const debut = computed(() => {
  const date = props.profile.debut;
  return date ? `${date.year}/${formatMonthDay(date.month, date.day)}` : null;
});
const links = computed(() =>
  [
    { href: props.profile.links.youtube, name: 'YouTube' },
    { href: props.profile.links.x, name: 'X' },
  ].filter((link) => link.href),
);
</script>

<template>
  <section class="member-profile">
    <h2>{{ m('profile.title') }}</h2>
    <p v-if="profile.description" :lang="lang">{{ profile.description }}</p>
    <dl>
      <dt>{{ m('birthday.label') }}</dt>
      <dd>
        {{ formatMonthDay(profile.birthday.month, profile.birthday.day) }}
      </dd>
      <template v-if="debut">
        <dt>{{ m('profile.debut') }}</dt>
        <dd>{{ debut }}</dd>
      </template>
      <template v-if="profile.fanName">
        <dt>{{ m('profile.fanName') }}</dt>
        <dd :lang="lang">{{ profile.fanName }}</dd>
      </template>
    </dl>
    <div v-if="links.length" class="member-profile__links">
      <a
        v-for="link in links"
        :key="link.name"
        :href="link.href!"
        target="_blank"
        rel="noopener"
        >{{ link.name }}<ExternalLink :size="16" aria-hidden="true"
      /></a>
    </div>
  </section>
</template>

<style scoped>
.member-profile {
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}
.member-profile h2 {
  margin: 0 0 8px;
  font-size: 17px;
  line-height: 24px;
}
.member-profile p {
  margin: 0;
  font-size: 14px;
  line-height: 22px;
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.member-profile dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px 16px;
  margin: 14px 0 0;
  font-size: 14px;
  line-height: 22px;
}
.member-profile dt {
  color: var(--text-muted);
}
.member-profile dd {
  margin: 0;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.member-profile__links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.member-profile__links a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text-brand);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
@media (hover: hover) {
  .member-profile__links a:hover {
    background: var(--surface-raised);
  }
}
.member-profile__links a:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
</style>
