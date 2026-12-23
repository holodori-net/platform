<script setup lang="ts">
import { ImageOff } from '@lucide/vue';

import { type GalleryPicture, viewerFiles } from '~/utils/member-gallery';

/**
 * A picture itself, in a frame of its shape: in a tile (small copy, loaded
 * when it comes near) and in the viewer (`full`). A shared package draws the
 * item it holds on top. A picture that cannot be loaded leaves an icon.
 */
const props = defineProps<{ full?: boolean; picture: GalleryPicture }>();
const emit = defineEmits<{ broken: [] }>();
const asset = useAssetUrl();
const files = computed(() => {
  const { image, item, thumbnail } = props.picture;
  if (props.full) return viewerFiles(props.picture, asset);
  return {
    item: item ? asset(item.thumbnail ?? item.image) : null,
    src: asset(thumbnail ?? image),
  };
});
const src = computed(() => files.value.src);
const item = computed(() => files.value.item);
const broken = ref(false);
watch(src, () => (broken.value = false));
function onBroken() {
  broken.value = true;
  emit('broken');
}
</script>

<template>
  <span
    class="member-picture"
    :class="[
      `member-picture--${picture.shape}`,
      { 'member-picture--full': full, 'pic-group': item },
    ]"
  >
    <ImageOff v-if="broken || !src" :size="28" aria-hidden="true" />
    <template v-else>
      <img
        :key="src"
        v-img-error="onBroken"
        :src="src"
        alt=""
        :class="{ pic: !item }"
        :loading="full ? 'eager' : 'lazy'"
        :decoding="full ? 'sync' : 'async'"
        draggable="false"
      />
      <img
        v-if="item"
        :key="item"
        :src="item"
        alt=""
        class="member-picture__item"
        :loading="full ? 'eager' : 'lazy'"
        :decoding="full ? 'sync' : 'async'"
        draggable="false"
      />
      <PictureNote v-if="picture.shape === 'art' || picture.shape === 'wide'" />
    </template>
  </span>
</template>

<style scoped>
/* The frame has the picture's proportions, so nothing moves as it loads. */
.member-picture {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  overflow: hidden;
  color: var(--text-muted);
}
.member-picture img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.member-picture--art {
  aspect-ratio: 760 / 1174;
}
.member-picture--wide {
  aspect-ratio: 16 / 9;
}
.member-picture--wide img {
  object-fit: cover;
}
.member-picture--square,
.member-picture--item,
.member-picture--tap,
.member-picture--title-small {
  aspect-ratio: 1;
}
/* The expressions are taller than wide, with the face at the bottom. No
   member's hair or ears reach above the part a tile shows. */
.member-picture--face {
  aspect-ratio: 12 / 13;
}
.member-picture--face.member-picture--full {
  aspect-ratio: 256 / 307;
}
.member-picture--face img {
  object-fit: cover;
  object-position: bottom;
}
.member-picture--title-medium {
  aspect-ratio: 17 / 8;
}
.member-picture--title-large {
  aspect-ratio: 120 / 37;
}
.member-picture--word {
  aspect-ratio: 2;
}
/* The shared package is stored narrower than the game draws it. */
.member-picture--package {
  aspect-ratio: 11 / 15;
  border-radius: 9% / 6.6%;
}
.member-picture--package img {
  object-fit: fill;
}
.member-picture--package .member-picture__item {
  position: absolute;
  left: 2.5%;
  top: 66.5%;
  width: 95%;
  height: auto;
  aspect-ratio: 1;
  transform: translateY(-50%);
  object-fit: contain;
}
/* White on black: the black goes away on the page, once it is there. */
.member-picture--tap img[data-loaded] {
  filter: invert(1);
  mix-blend-mode: multiply;
}
html[data-theme$='dark'] .member-picture--tap img[data-loaded] {
  filter: none;
  mix-blend-mode: screen;
}
</style>
