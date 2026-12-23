<script setup lang="ts">
interface Meta {
  masterVersion: string;
  versionCode: number;
}

const { path, t } = useSite();
const { data: meta } = useApi<Meta>('meta', '/meta');
const appVersion = useRuntimeConfig().public.appVersion.slice(0, 7);
</script>

<template>
  <footer class="site-footer">
    <div class="site-footer__inner">
      <div class="site-footer__about">
        <div class="site-footer__brand">holodori<i>-net</i></div>
        <p>{{ t('footer.disclaimer') }}</p>
      </div>
      <div class="site-footer__links">
        <NuxtLink :to="path('/about')">{{ t('footer.about') }}</NuxtLink>
        <NuxtLink :to="path('/privacy')">{{ t('footer.privacy') }}</NuxtLink>
        <NuxtLink :to="path('/terms')">{{ t('footer.terms') }}</NuxtLink>
      </div>
      <div class="site-footer__version">
        <!-- The footer's only way to the changelog: it stays without a version. -->
        <NuxtLink :to="path('/changelog')" :title="t('footer.changelog')"
          >{{ t('footer.dataVersion')
          }}{{ meta ? ` ${meta.masterVersion.slice(0, 7)}` : '' }}</NuxtLink
        >
        · <span class="site-footer__app">App {{ appVersion }}</span>
      </div>
    </div>
  </footer>
</template>

<style scoped>
/* The data version reads as a caption; the underline tells it is a link. */
.site-footer__version a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.site-footer__app {
  white-space: nowrap;
}
@media (hover: hover) {
  .site-footer__version a:hover {
    color: var(--text);
  }
}
</style>
