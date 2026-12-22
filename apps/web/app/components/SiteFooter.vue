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
        <NuxtLink :to="path('/changelog')">{{
          t('footer.changelog')
        }}</NuxtLink>
        <NuxtLink :to="path('/privacy')">{{ t('footer.privacy') }}</NuxtLink>
        <NuxtLink :to="path('/terms')">{{ t('footer.terms') }}</NuxtLink>
      </div>
      <div class="site-footer__version">
        <template v-if="meta"
          ><NuxtLink :to="path('/changelog')"
            >{{ t('footer.dataVersion') }}
            {{ meta.masterVersion.slice(0, 7) }}</NuxtLink
          >
          · </template
        >App {{ appVersion }}
      </div>
    </div>
  </footer>
</template>

<style scoped>
/* The data version reads as a caption that happens to lead somewhere. */
.site-footer__version a {
  color: inherit;
}
@media (hover: hover) {
  .site-footer__version a:hover {
    color: var(--text);
  }
}
</style>
