<script setup lang="ts">
import type { LegalInline } from '~/utils/legal';

/** The runs of one clause of a legal page. */
defineProps<{ runs: LegalInline[] }>();
const { path } = useSite();
</script>

<template>
  <template v-for="(run, index) in runs" :key="index"
    ><template v-if="typeof run === 'string'">{{ run }}</template
    ><b v-else-if="'bold' in run">{{ run.bold }}</b
    ><NuxtLink v-else-if="run.href.startsWith('/')" :to="path(run.href)">{{
      run.text
    }}</NuxtLink
    ><a v-else :href="run.href">{{ run.text }}</a></template
  >
</template>
