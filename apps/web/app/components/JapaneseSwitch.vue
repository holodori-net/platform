<script setup lang="ts">
/** The switch 「日文原文」 beside spoken lines (see `useJapaneseText`). */
const on = defineModel<boolean>({ required: true });
const { t } = useSite();
</script>

<template>
  <label class="ja-switch">
    <span>{{ t('voice.japanese') }}</span>
    <input v-model="on" type="checkbox" role="switch" />
    <span class="ja-switch__track" aria-hidden="true"><span /></span>
  </label>
</template>

<style scoped>
.ja-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  font-size: 14px;
  cursor: pointer;
}
.ja-switch input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}
.ja-switch__track {
  position: relative;
  display: inline-block;
  width: 46px;
  height: 26px;
  border-radius: 99px;
  background: color-mix(in srgb, var(--border-control) 75%, var(--surface));
  transition: background-color 0.15s;
}
.ja-switch__track span {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 99px;
  /* fixed-colour: switch knobs are white in light and dark, as designed. */
  background: #ffffff;
  box-shadow: 0 1px 2px #0003;
  transition: left 0.15s;
}
.ja-switch input:checked + .ja-switch__track {
  background: var(--action);
}
.ja-switch input:checked + .ja-switch__track span {
  left: 23px;
}
.ja-switch input:focus-visible + .ja-switch__track {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
@media (hover: hover) {
  .ja-switch:hover .ja-switch__track {
    filter: brightness(0.92);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ja-switch__track,
  .ja-switch__track span {
    transition: none;
  }
}
</style>
