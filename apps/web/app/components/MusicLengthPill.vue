<script setup lang="ts">
import { gameIcons } from '~/utils/game-assets';
import { formatLength } from '~/utils/music';

/** The song length with the game's clock icon, bold. */
const props = defineProps<{ seconds: number }>();
const text = useMusicText();
</script>

<template>
  <span class="music-length"
    ><span class="hd-sr">{{ text('length.label') }} </span
    ><img :src="gameIcons.clock" alt="" aria-hidden="true" />{{
      formatLength(props.seconds)
    }}</span
  >
</template>

<style scoped>
.music-length {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  background: var(--pill-neutral);
  color: var(--text);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.music-length img {
  flex: none;
  width: 14px;
  height: 14px;
  filter: brightness(0);
  opacity: 0.6;
}
html[data-theme$='dark'] .music-length img {
  filter: brightness(0) invert(1);
  opacity: 0.75;
}
</style>
