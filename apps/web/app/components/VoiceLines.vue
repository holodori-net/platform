<script setup lang="ts">
import type { VoiceRow } from '~/components/VoiceLineRow.vue';

/**
 * Spoken lines with what is said in them (P1Detail 卡片語音): one row per
 * line, in one list per group side by side where they fit. The texts are in
 * the game language; a switch adds the Japanese original below each.
 */
const props = defineProps<{
  groups: readonly (readonly VoiceRow[])[];
  title: string;
}>();
const asset = useAssetUrl();
const voice = useVoicePlayer();
const { on, shown, translated } = useJapaneseText();

const lists = computed(() =>
  props.groups
    .map((group) =>
      group.flatMap((line) => {
        const src = asset(line.audio);
        return src ? [{ ...line, src, state: voice.stateOf(src) }] : [];
      }),
    )
    .filter((group) => group.length),
);
const time = computed(() => ({
  current: voice.currentTime.value,
  duration: voice.duration.value,
}));
</script>

<template>
  <section v-if="lists.length" class="voice-lines" :aria-label="title">
    <div class="voice-lines__head">
      <h2>{{ title }}</h2>
      <JapaneseSwitch v-if="translated" v-model="on" />
    </div>
    <div class="voice-lines__groups">
      <ul v-for="(list, n) in lists" :key="n">
        <VoiceLineRow
          v-for="line in list"
          :key="line.id"
          :japanese="shown"
          :line="line"
          :state="line.state"
          :time="time"
          @toggle="voice.toggle(line.src)"
        />
      </ul>
    </div>
  </section>
</template>

<style scoped>
/* The block turns into one column by its own width, not the window's. */
.voice-lines {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.voice-lines__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
}
.voice-lines h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.voice-lines__groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}
.voice-lines ul {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  overflow: hidden;
}
/* Folded, the long line keeps the two lists beside it level. */
.voice-lines :deep(.voice-line--folded) {
  min-height: 114px;
}
@container (max-width: 760px) {
  .voice-lines__groups {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  /* One list on phones: the groups join into one box. */
  .voice-lines ul:not(:first-child) {
    border-top-color: color-mix(in srgb, var(--border) 60%, var(--surface));
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }
  .voice-lines ul:not(:last-child) {
    border-bottom: 0;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }
  .voice-lines :deep(.voice-line--folded) {
    min-height: 0;
  }
}
</style>
