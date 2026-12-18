<script setup lang="ts">
import type { DisplaySection } from '~/composables/useCardDisplay';

/**
 * A card tile waiting for its card (P1Loading*): the 16:9 art, the name,
 * the member and, in the tile's subgrid rows, each section the tile shows
 * (a title and two lines; the stats as one line).
 */
const props = defineProps<{ sections?: DisplaySection[] }>();
const rows = computed(() => props.sections ?? ['stats']);
</script>

<template>
  <article
    class="card-tile card-tile--skeleton"
    :style="{ gridRow: `span ${3 + rows.length}` }"
  >
    <span class="sk card-tile__art" />
    <div class="card-tile__head">
      <span class="sk card-tile__sk-name" />
    </div>
    <span class="card-tile__member"
      ><span class="sk card-tile__sk-member"
    /></span>
    <template v-for="section in rows" :key="section">
      <div v-if="section === 'stats'" class="card-tile__stats">
        <span class="sk card-tile__sk-stats" />
      </div>
      <div v-else class="card-tile__section">
        <span class="sk card-tile__sk-title" />
        <span class="sk card-tile__sk-line" />
        <span class="sk card-tile__sk-line card-tile__sk-line--short" />
      </div>
    </template>
  </article>
</template>
