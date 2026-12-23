<script setup lang="ts">
import { ChevronLeft, ChevronRight, X } from '@lucide/vue';

import { gameLanguageTags } from '~/utils/locales';
import { type GalleryPicture, viewerFiles } from '~/utils/member-gallery';

/**
 * A picture in large, with where it comes from (P8MemberAssetStates 2):
 * steps through the pictures of its section, by the buttons or the arrow
 * keys. Esc, the close button or a press beside it closes it, and the focus
 * goes back to the tile.
 */
const props = defineProps<{ pictures: GalleryPicture[] }>();
const index = defineModel<null | number>({ required: true });
const { game } = useSite();
const m = useMemberText();
const asset = useAssetUrl();
const dialog = ref<HTMLDialogElement>();
const picture = computed(() =>
  index.value === null ? null : (props.pictures[index.value] ?? null),
);
const lang = computed(() =>
  picture.value?.gameText ? gameLanguageTags[game.value] : undefined,
);

watch(picture, async (now) => {
  await nextTick();
  if (now && !dialog.value?.open) dialog.value?.showModal();
});
/** The pictures before and after, loaded ahead; held so they stay decoded. */
let ahead: HTMLImageElement[] = [];
watch(index, (now) => {
  const { length } = props.pictures;
  if (now === null || length < 2) {
    ahead = [];
    return;
  }
  ahead = [...new Set([(now + 1) % length, (now - 1 + length) % length])]
    .map((at) => viewerFiles(props.pictures[at]!, asset))
    .flatMap(({ item, sizes, src, srcset }) => [
      { sizes, src, srcset },
      { sizes: undefined, src: item, srcset: undefined },
    ])
    .flatMap(({ sizes, src, srcset }) => {
      if (!src) return [];
      const image = new Image();
      image.fetchPriority = 'low';
      if (sizes) image.sizes = sizes;
      if (srcset) image.srcset = srcset;
      image.src = src;
      return [image];
    });
});
function step(by: number) {
  const count = props.pictures.length;
  if (index.value === null || count < 2) return;
  index.value = (index.value + by + count) % count;
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') step(-1);
  else if (event.key === 'ArrowRight') step(1);
  else return;
  event.preventDefault();
}
</script>

<template>
  <dialog
    ref="dialog"
    class="picture-dialog"
    aria-labelledby="picture-dialog-name"
    @click.self="dialog?.close()"
    @close="index = null"
    @keydown="onKey"
  >
    <div v-if="picture" class="picture-dialog__box">
      <div class="picture-dialog__head">
        <h2 id="picture-dialog-name" :lang="lang">{{ picture.name }}</h2>
        <button
          type="button"
          class="picture-dialog__button picture-dialog__button--quiet"
          :aria-label="m('pictures.close')"
          @click="dialog?.close()"
        >
          <X :size="20" aria-hidden="true" />
        </button>
      </div>
      <div
        class="picture-dialog__picture"
        :class="`picture-dialog__picture--${picture.shape}`"
      >
        <MemberPicture full :picture="picture" />
      </div>
      <p>{{ picture.source }}</p>
      <div v-if="pictures.length > 1" class="picture-dialog__steps">
        <button
          type="button"
          class="picture-dialog__button"
          :aria-label="m('pictures.prev')"
          @click="step(-1)"
        >
          <ChevronLeft :size="20" aria-hidden="true" />
        </button>
        <span aria-live="polite">{{ index! + 1 }} / {{ pictures.length }}</span>
        <button
          type="button"
          class="picture-dialog__button"
          :aria-label="m('pictures.next')"
          @click="step(1)"
        >
          <ChevronRight :size="20" aria-hidden="true" />
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.picture-dialog {
  width: min(520px, calc(100vw - 32px));
  max-width: none;
  max-height: calc(100dvh - 32px);
  padding: 0;
  border: 0;
  border-radius: 20px;
  background: var(--surface);
  color: var(--text);
}
.picture-dialog:has(.picture-dialog__picture--wide) {
  width: min(860px, calc(100vw - 32px));
}
.picture-dialog::backdrop {
  background: var(--scrim);
}
.picture-dialog__box {
  box-sizing: border-box;
  padding: 16px;
}
.picture-dialog__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.picture-dialog h2 {
  margin: 0;
  min-width: 0;
  font-size: 15px;
  line-height: 24px;
  overflow-wrap: anywhere;
}
/* The buttons, name and source take about 200px: the picture gets the rest
   of the window's height, and its width follows from its proportions. */
.picture-dialog__picture {
  --ratio: 1;
  width: min(
    var(--width, 420px),
    100vw - 64px,
    (100dvh - 240px) * var(--ratio)
  );
  margin: 8px auto 12px;
  border-radius: 8px;
  overflow: hidden;
}
.picture-dialog__picture--art {
  --ratio: 0.647;
}
.picture-dialog__picture--face {
  --ratio: 0.834;
}
.picture-dialog__picture--wide {
  --width: 828px;
  --ratio: 1.777;
}
.picture-dialog__picture--package {
  --width: 330px;
  --ratio: 0.733;
}
.picture-dialog__picture--title-small,
.picture-dialog__picture--tap {
  --width: 256px;
}
.picture-dialog__picture--title-medium {
  --ratio: 2.125;
}
.picture-dialog__picture--title-large {
  --width: 488px;
  --ratio: 3.243;
}
.picture-dialog__picture--word {
  --ratio: 2;
}
.picture-dialog p {
  margin: 0 0 12px;
  text-align: center;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.picture-dialog__steps {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  /* Quick presses on a button would select the count beside it. */
  user-select: none;
}
.picture-dialog__steps span {
  min-width: 56px;
  text-align: center;
}
.picture-dialog__button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
.picture-dialog__button--quiet {
  border-color: transparent;
  background: transparent;
}
@media (hover: hover) {
  .picture-dialog__button:hover {
    background: var(--brand-subtle);
  }
}
.picture-dialog__button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
</style>
