<script setup lang="ts">
import type { MusicDisplay } from '~/composables/useMusicDisplay';

/**
 * A music card waiting for its song (P2LoadingMusic): the jacket, then
 * blocks the size of what the 顯示 panel shows, so the list does not move
 * when the songs arrive.
 */
const props = defineProps<{ display: MusicDisplay }>();
const hasBody = computed(() => props.display.info || props.display.eff);
const rows = computed(
  () => 1 + (hasBody.value ? 1 : 0) + (props.display.extra ? 1 : 0),
);
</script>

<template>
  <article class="music-sk" :style="{ gridRow: `span ${rows}` }">
    <span class="sk music-sk__jacket" />
    <div v-if="hasBody" class="music-sk__body">
      <template v-if="props.display.info">
        <span class="music-sk__line music-sk__line--title"
          ><span class="sk" style="width: 80%"
        /></span>
        <span class="music-sk__line music-sk__line--ja"
          ><span class="sk" style="width: 50%"
        /></span>
        <span class="music-sk__line music-sk__line--singer"
          ><span class="sk" style="width: 60%"
        /></span>
        <span class="music-sk__pills"
          ><span class="sk" style="width: 52px" /><span
            class="sk"
            style="width: 60px"
        /></span>
        <span class="music-sk__cells">
          <span v-for="n in 4" :key="n" class="music-sk__cell"
            ><span class="sk music-sk__level" /><span
              class="sk music-sk__notes"
          /></span>
        </span>
      </template>
      <span v-if="props.display.eff" class="music-sk__eff">
        <span v-for="n in 4" :key="n" class="sk" />
      </span>
    </div>
    <div v-if="props.display.extra" class="music-sk__table">
      <span v-for="n in 7" :key="n" class="sk" />
    </div>
  </article>
</template>

<style scoped>
.music-sk {
  display: grid;
  grid-template-rows: subgrid;
  row-gap: 10px;
  align-content: start;
  min-width: 0;
}
.music-sk__jacket {
  aspect-ratio: 1;
  border-radius: 14px;
}
.music-sk__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.music-sk__line {
  display: flex;
  align-items: center;
}
.music-sk__line--title {
  height: 22px;
}
.music-sk__line--title .sk {
  height: 16px;
}
.music-sk__line--ja {
  height: 17px;
  margin-top: -3px;
}
.music-sk__line--ja .sk {
  height: 10px;
}
.music-sk__line--singer {
  height: 20px;
}
.music-sk__line--singer .sk {
  height: 12px;
}
.music-sk__pills {
  display: flex;
  gap: 6px;
  margin-top: 2px;
}
.music-sk__pills .sk {
  height: 24px;
  border-radius: 999px;
}
.music-sk__cells {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  margin-top: auto;
  padding-top: 6px;
}
.music-sk__cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.music-sk__level {
  width: 100%;
  height: 20px;
  border-radius: 5px;
}
.music-sk__notes {
  width: 60%;
  height: 10px;
  margin: 2px 0 17px;
}
.music-sk__eff {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin-top: 8px;
  padding: 8px 0;
}
.music-sk__eff .sk {
  height: 10px;
}
.music-sk__table {
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 11px;
  border-top: 1px solid var(--border);
}
.music-sk__table .sk {
  width: 75%;
  height: 10px;
}
</style>
