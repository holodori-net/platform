<script setup lang="ts">
import { skillTextSegments } from '@holodori/og/card-detail';
import { gameIcons } from '~/utils/game-assets';

/**
 * A skill text of the game: attribute names get their icon, and values that
 * rose from `previous` (the level before) are marked.
 */
const props = defineProps<{ previous?: string; text: string }>();
const segments = computed(() => skillTextSegments(props.text, props.previous));
const attributeTypes = { cute: 1, happy: 3, pure: 2 } as const;
/** The name follows the icon, so a failed icon just goes (P1LoadingParts 6). */
const broken = ref(false);
</script>

<template>
  <template v-for="(segment, index) in segments" :key="index">
    <span v-if="segment.attribute" class="skill-text__attribute"
      ><img
        v-if="gameIcons.attribute(attributeTypes[segment.attribute]) && !broken"
        v-img-error="() => (broken = true)"
        :src="gameIcons.attribute(attributeTypes[segment.attribute])!"
        alt=""
        class="pic pic--disc"
        aria-hidden="true"
        loading="lazy"
      />{{ segment.text }}</span
    >
    <b v-else-if="segment.raised" class="skill-text__raised">{{
      segment.text
    }}</b>
    <template v-else>{{ segment.text }}</template>
  </template>
</template>

<style scoped>
.skill-text__attribute {
  white-space: nowrap;
}
.skill-text__attribute img {
  display: inline-block;
  width: 1.25em;
  height: 1.25em;
  margin: 0 2px 0 1px;
  vertical-align: -0.25em;
  object-fit: contain;
}
.skill-text__raised {
  color: var(--text-brand);
}
</style>
