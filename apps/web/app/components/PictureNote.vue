<script setup lang="ts">
/**
 * "The picture is loading", over a large picture: it follows an `<img>` of
 * the class `pic` in a positioned box and shows with its hint (site.css).
 */
const app = useAppText();
</script>

<template>
  <span class="pic-note" role="status"
    ><span class="spin" aria-hidden="true" />{{ app('pictureLoading') }}</span
  >
</template>
