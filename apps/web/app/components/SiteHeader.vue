<script setup lang="ts">
/**
 * The site header (P1Changelog notes 1-2): the theme member's card
 * thumbnail and the wordmark, the main navigation as plain links in the
 * old site's style, then search, install, settings, and the account with its
 * notifications. On phones the navigation takes a second row of its own.
 */
const { path, t } = useSite();
const route = useRoute();
// A navigation that waits for its page already marks where it goes.
const { target } = useNavProgress();
const currentPath = computed(() => target.value ?? route.path);
const { icons } = useSiteIcon();
const { user } = useAccount();
/** Without its picture the wordmark stands alone (P1LoadingParts 6). */
const logoBroken = ref(false);
watch(
  () => icons.value.logo,
  () => (logoBroken.value = false),
);
const links = computed(() => [
  { label: t('nav.members'), to: path('/members') },
  { label: t('nav.cards'), to: path('/cards') },
  { label: t('nav.music'), to: path('/music') },
]);
</script>

<template>
  <header class="site-header">
    <div class="site-header__inner">
      <NuxtLink :to="path('/')" class="site-brand">
        <img
          v-if="!logoBroken"
          :key="icons.logo"
          v-img-error="() => (logoBroken = true)"
          :src="icons.logo"
          alt=""
          width="32"
          height="32"
          class="site-brand__logo pic"
        /><span>holodori<i>-net</i></span>
      </NuxtLink>
      <nav :aria-label="t('nav.main')" class="site-nav">
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          :aria-current="currentPath.startsWith(link.to) ? 'page' : undefined"
        >
          {{ link.label }}
        </NuxtLink>
      </nav>
      <div class="site-header__spacer" />
      <div class="site-header__tools">
        <SiteSearch />
        <SiteInstall />
        <SiteSettings :class="{ 'site-settings--in-menu': user }" />
        <SiteNotifications v-if="user" :key="user.id" />
        <SiteAccount />
      </div>
    </div>
  </header>
</template>
