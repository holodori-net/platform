<script setup lang="ts">
import { entryLocales } from '~/utils/locales';

// The entry point goes to the languages the visitor last chose, or picks
// them from Accept-Language on a first visit.
const headers = useRequestHeaders(['accept-language']);
const { prefs } = usePrefs();
const { game, site } = entryLocales(
  import.meta.server
    ? headers['accept-language']
    : navigator.languages.join(','),
  prefs.value,
);
await navigateTo(`/${site}/${game}/`, {
  redirectCode: 302,
  replace: true,
});
</script>

<template>
  <div />
</template>
