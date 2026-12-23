<script setup lang="ts">
import { gameIcons } from '~/utils/game-assets';

/** "N stars" followed by the game's star icons, overlapping by a quarter. */
const props = withDefaults(defineProps<{ n: number; size?: number }>(), {
  size: 16,
});
const { t } = useSite();
/** The text before the icons says it all when they fail to load. */
const broken = ref(false);
</script>

<template>
  <span
    role="img"
    :aria-label="t('rarity.stars', { n: props.n })"
    class="rarity-stars"
  >
    <span aria-hidden="true" class="rarity-stars__text">{{
      t('rarity.stars', { n: props.n })
    }}</span>
    <span v-if="!broken" aria-hidden="true" class="rarity-stars__icons">
      <img
        v-for="i in props.n"
        :key="i"
        v-img-error="() => (broken = true)"
        :src="gameIcons.rarityStar"
        class="pic pic--disc"
        alt=""
        :width="props.size"
        :height="props.size"
        :style="i > 1 ? { marginLeft: `-${props.size / 4}px` } : undefined"
      />
    </span>
  </span>
</template>
