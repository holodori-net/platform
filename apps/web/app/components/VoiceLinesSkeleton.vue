<script setup lang="ts">
/** The place of `VoiceLines` while a page loads: its rows as blocks. */
defineProps<{
  /** The width of each row's text (%), by group. */
  groups: readonly (readonly number[])[];
}>();
</script>

<template>
  <div class="voice-sk" aria-hidden="true">
    <span class="sk voice-sk__title" />
    <div class="voice-sk__groups">
      <div v-for="(group, n) in groups" :key="n" class="voice-sk__group">
        <div v-for="(width, row) in group" :key="row" class="voice-sk__row">
          <span class="sk voice-sk__play" />
          <span class="sk voice-sk__name" />
          <span class="sk voice-sk__text" :style="{ width: `${width}%` }" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.voice-sk {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.voice-sk__title {
  width: 110px;
  height: 24px;
  margin: 8px 0;
}
.voice-sk__groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}
.voice-sk__group {
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  overflow: hidden;
}
.voice-sk__row {
  display: grid;
  grid-template-columns: 40px 80px minmax(0, 1fr);
  gap: 0 12px;
  align-items: center;
  padding: 8px 16px 8px 12px;
}
.voice-sk__row + .voice-sk__row {
  border-top: 1px solid color-mix(in srgb, var(--border) 60%, var(--surface));
}
.voice-sk__play {
  width: 40px;
  height: 40px;
  border-radius: 99px;
}
.voice-sk__name {
  width: 52px;
  height: 14px;
}
.voice-sk__text {
  height: 14px;
}
@container (max-width: 760px) {
  .voice-sk__groups {
    grid-template-columns: minmax(0, 1fr);
  }
  .voice-sk__row {
    grid-template-columns: 40px minmax(0, 1fr);
    gap: 6px 12px;
    padding: 10px 12px;
  }
  .voice-sk__play {
    grid-row: 1 / 3;
  }
  .voice-sk__name,
  .voice-sk__text {
    grid-column: 2;
  }
}
</style>
