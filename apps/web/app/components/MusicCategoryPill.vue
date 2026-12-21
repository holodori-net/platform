<script setup lang="ts">
import type { MusicCategory } from '@holodori/game-data/model/music';

import { gameIcons } from '~/utils/game-assets';

/**
 * The song category in the game's colours (uPalette MusicOriginal /
 * MusicCover), drawn as quietly as the length pill: a pale fill, the disc
 * icon and the label in a darker shade. List cards and the song page share it.
 */
const props = defineProps<{ category: MusicCategory }>();
const text = useMusicText();
</script>

<template>
  <span class="music-category" :class="`music-category--${props.category}`"
    ><span
      class="music-category__disc"
      aria-hidden="true"
      :style="{ '--disc': `url(${gameIcons.disc})` }"
    />{{ text(`category.${props.category}`) }}</span
  >
</template>

<style scoped>
.music-category {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 9px 0 7px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  background: var(--category-bg);
  color: var(--category-text);
}
.music-category--original {
  /* fixed-colour: song category colours, the same in every theme. */
  --category-bg: #d6f4ff;
  --category-text: #1d6a86;
}
.music-category--cover {
  /* fixed-colour: song category colours, the same in every theme. */
  --category-bg: #ffe8c1;
  --category-text: #86560a;
}
html[data-theme$='dark'] .music-category--original {
  /* fixed-colour: song category colours, the same in every theme. */
  --category-bg: #a4e6ff2e;
  --category-text: var(--song-original);
}
html[data-theme$='dark'] .music-category--cover {
  /* fixed-colour: song category colours, the same in every theme. */
  --category-bg: #ffcd752e;
  --category-text: var(--song-cover);
}
.music-category__disc {
  flex: none;
  width: 13px;
  height: 13px;
  background: currentColor;
  mask: var(--disc) center / contain no-repeat;
}
</style>
