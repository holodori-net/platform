<script setup lang="ts">
import type { GalleryPicture } from '~/utils/member-gallery';

import { gameLanguageTags } from '~/utils/locales';

/**
 * A picture on the member's 圖片 page (P8MemberGallery): opens the viewer, or
 * leads to the card that comes with it. One that cannot be loaded keeps its
 * name and does nothing.
 */
const props = defineProps<{ picture: GalleryPicture }>();
const emit = defineEmits<{ open: [] }>();
const { game, path } = useSite();
const m = useMemberText();
const lang = computed(() =>
  props.picture.gameText ? gameLanguageTags[game.value] : undefined,
);
const broken = ref(false);
const link = resolveComponent('NuxtLink');
const kind = computed(() =>
  props.picture.cardId ? 'link' : broken.value ? 'still' : 'button',
);
const attributes = computed(() =>
  kind.value === 'link'
    ? { to: path(`/cards/${props.picture.cardId}`) }
    : kind.value === 'button'
      ? {
          'aria-haspopup': 'dialog' as const,
          'aria-label': m('pictures.enlarge', { name: props.picture.name }),
          onClick: () => emit('open'),
          type: 'button' as const,
        }
      : {},
);
</script>

<template>
  <component
    :is="kind === 'link' ? link : kind === 'button' ? 'button' : 'div'"
    class="picture-tile"
    :class="[
      `picture-tile--${picture.shape}`,
      { 'picture-tile--still': kind === 'still' },
    ]"
    v-bind="attributes"
  >
    <span class="picture-tile__frame">
      <MemberPicture :picture="picture" @broken="broken = true" />
    </span>
    <span v-if="picture.tile" class="picture-tile__name" :lang="lang">{{
      picture.tile
    }}</span>
    <span v-else-if="kind !== 'button'" class="hd-sr">{{ picture.name }}</span>
  </component>
</template>

<style scoped>
.picture-tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}
.picture-tile--still {
  cursor: default;
}
.picture-tile__frame {
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  overflow: hidden;
}
.picture-tile__name {
  overflow-wrap: anywhere;
}
/* A cut-out figure or thing never touches the edge. On the picture, so its
   loading hint covers the tile. */
.picture-tile--art :deep(.member-picture) img,
.picture-tile--item :deep(.member-picture) img,
.picture-tile--outfit :deep(.member-picture) img {
  padding: 8%;
}
/* Titles and packages are drawn with their own edge. */
.picture-tile[class*='--title'] {
  gap: 4px;
}
.picture-tile[class*='--title'] .picture-tile__frame {
  border: 0;
  border-radius: 8px;
  background: transparent;
}
.picture-tile--package .picture-tile__frame {
  border: 0;
  border-radius: 9% / 6.6%;
  background: transparent;
}
.picture-tile--word .picture-tile__frame,
.picture-tile--tap .picture-tile__frame {
  flex: 1;
  min-height: 88px;
}
.picture-tile--word :deep(.member-picture) {
  max-width: 176px;
}
.picture-tile--tap :deep(.member-picture) {
  width: 64px;
}
.picture-tile--art .picture-tile__frame,
.picture-tile--art :deep(.member-picture) {
  height: 100%;
}
.picture-tile--art :deep(.member-picture) {
  aspect-ratio: auto;
}
@media (hover: hover) {
  .picture-tile:not(.picture-tile--still):hover .picture-tile__frame {
    border-color: var(--text-brand);
    background: var(--surface-raised);
  }
  .picture-tile[class*='--title']:hover .picture-tile__frame {
    background: transparent;
    filter: brightness(1.05);
  }
  .picture-tile--package:not(.picture-tile--still):hover .picture-tile__frame {
    background: transparent;
    box-shadow: 0 0 0 2px var(--text-brand);
  }
}
.picture-tile:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 16px;
}
</style>
