<script setup lang="ts">
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Maximize,
  Minimize,
  Pause,
  Play,
  X,
  ZoomIn,
  ZoomOut,
} from '@lucide/vue';

import {
  clampZoom,
  fitPicture,
  maxScale,
  noZoom,
  originalScale,
  type Rect,
  type ViewerPicture,
  type Zoom,
  zoomAt,
} from '~/utils/picture-viewer';

/**
 * The one enlarged view of the site (P8View*): a page hands over a run of
 * pictures and where to start, and never draws a viewer of its own. It fills
 * the window with the original file, steps through the run, and zooms to the
 * original size. What is not a plain picture (a card with its movie) goes in
 * the default slot, with its buttons in `actions`, its `name` and `source`.
 */
const props = defineProps<{
  name?: string;
  pictures?: ViewerPicture[];
  source?: string;
}>();
const slots = defineSlots<{ actions?(): unknown; default?(): unknown }>();
const open = defineModel<boolean>('open', { required: true });
const index = defineModel<number>('index', { default: 0 });
/** A slideshow: whether it plays. Left out, there is nothing to pause. */
const playing = defineModel<boolean | undefined>('playing', {
  default: undefined,
});
/** The reader is busy with the picture, so a slideshow waits. */
const held = defineModel<boolean>('held', { default: false });
const app = useAppText();

const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const root = useTemplateRef<HTMLElement>('root');
const stage = useTemplateRef<HTMLElement>('stage');
const strip = useTemplateRef<HTMLElement>('strip');
const main = useTemplateRef<HTMLImageElement>('main');
const over = useTemplateRef<HTMLImageElement>('over');
const under = useTemplateRef<HTMLImageElement>('under');

const pictures = computed(() => props.pictures ?? []);
const picture = computed(() => pictures.value[index.value] ?? null);
const many = computed(() => pictures.value.length > 1);
const title = computed(() => picture.value?.name ?? props.name ?? '');

function step(by: number) {
  const { length } = pictures.value;
  if (length > 1) index.value = (index.value + by + length) % length;
}

// --- Opening and closing: a modal dialog, which keeps the focus inside, goes
// by Esc and a phone's back button, and gives the focus back ---
watch(
  open,
  (now) => {
    if (now && !dialog.value?.open) {
      dialog.value?.showModal();
      measure();
      reveal('instant');
    } else if (!now && dialog.value?.open) dialog.value.close();
    if (!now) {
      reset();
      hovered.value = false;
      focused.value = false;
    }
  },
  { flush: 'post' },
);
function close() {
  open.value = false;
}
function onCancel(event: Event) {
  if (!zoomed.value) return;
  event.preventDefault();
  reset();
}

// --- The whole screen, where the browser can: the button, or from the start ---
const canFullscreen = ref(false);
const fullscreen = ref(false);
/** Opened on the whole screen, so leaving that leaves the viewer. */
let closesWithScreen = false;
async function enterFullscreen() {
  if (!root.value?.requestFullscreen) return;
  try {
    await root.value.requestFullscreen();
    closesWithScreen = true;
  } catch {
    // Refused: the viewer still covers the page.
  }
}
function toggleFullscreen() {
  closesWithScreen = false;
  if (fullscreen.value) void document.exitFullscreen();
  else void root.value?.requestFullscreen().catch(() => undefined);
}
function onFullscreenChange() {
  const now = !!root.value && document.fullscreenElement === root.value;
  if (fullscreen.value && !now && closesWithScreen) close();
  fullscreen.value = now;
}
defineExpose({ enterFullscreen });

// --- The original: waited for, there or failed ---
const status = ref<'failed' | 'ready' | 'waiting'>('waiting');
const previewed = ref(false);
const attempt = ref(0);
/** The original's own size, once it is there. */
const natural = ref<null | { height: number; width: number }>(null);
const run = computed(() => `${picture.value?.key}#${attempt.value}`);
const isThere = (img: HTMLImageElement | null) =>
  !!img?.complete && img.naturalWidth > 0;

function settle() {
  const { value: img } = main;
  if (!img || !isThere(img) || (over.value && !isThere(over.value))) return;
  natural.value = { height: img.naturalHeight, width: img.naturalWidth };
  status.value = 'ready';
}
watch(
  [open, run],
  () => {
    natural.value = null;
    status.value = picture.value?.image ? 'waiting' : 'failed';
    previewed.value = isThere(under.value);
    // A picture that is there already shows at once, before the next frame.
    settle();
  },
  { flush: 'post' },
);
/** A picture is drawn a moment after its file is there: until then the page's copy stays. */
function onLoad(event: Event) {
  const now = run.value;
  const done = () => {
    if (run.value === now) settle();
  };
  (event.target as HTMLImageElement).decode().then(done, done);
}

/** The pictures before and after, loaded ahead; held so they stay decoded. */
let ahead: HTMLImageElement[] = [];
watch([open, index], ([now, at]) => {
  const { length } = pictures.value;
  if (!now || length < 2) {
    ahead = [];
    return;
  }
  ahead = [...new Set([(at + 1) % length, (at - 1 + length) % length])]
    .flatMap((n) => {
      const next = pictures.value[n]!;
      return [next.image, next.item?.image];
    })
    .flatMap((src) => {
      if (!src) return [];
      const image = new Image();
      image.fetchPriority = 'low';
      image.src = src;
      return [image];
    });
});

// --- Where the picture goes ---
const view = ref({ height: 0, width: 0 });
const space = ref<Rect>({ height: 0, width: 0, x: 0, y: 0 });
/** The page's copy, for the proportions of a picture of unknown size. */
const previewSize = ref<null | { height: number; width: number }>(null);
function measure() {
  if (!root.value || !stage.value) return;
  const { clientHeight, clientWidth, offsetLeft, offsetTop } = stage.value;
  const style = getComputedStyle(stage.value);
  const [top, right, bottom, left] = [
    style.paddingTop,
    style.paddingRight,
    style.paddingBottom,
    style.paddingLeft,
  ].map(Number.parseFloat) as [number, number, number, number];
  view.value = {
    height: root.value.clientHeight,
    width: root.value.clientWidth,
  };
  space.value = {
    height: clientHeight - top - bottom,
    width: clientWidth - left - right,
    x: offsetLeft + left,
    y: offsetTop + top,
  };
}
const own = computed(() => {
  const { ratio, size } = picture.value ?? {};
  const known =
    natural.value ?? (size ? { height: size[1], width: size[0] } : null);
  if (known && ratio)
    return { height: known.width / ratio, width: known.width };
  return known;
});
const fitted = computed(() =>
  own.value
    ? fitPicture(own.value, space.value)
    : previewSize.value
      ? fitPicture(previewSize.value, space.value, false)
      : space.value,
);
function onPreview() {
  if (!isThere(under.value)) return;
  previewed.value = true;
  previewSize.value = {
    height: under.value!.naturalHeight,
    width: under.value!.naturalWidth,
  };
}
watch(
  [open, run],
  () => {
    previewSize.value = null;
    onPreview();
    measure();
  },
  { flush: 'post' },
);

// --- Zooming and moving ---
const zoom = ref<Zoom>(noZoom);
const zoomed = computed(() => zoom.value.scale > 1);
/** A finger pulls the picture sideways to the next, or down to close. */
const pull = ref({ x: 0, y: 0 });
const moving = ref(false);
const original = computed(() =>
  own.value ? originalScale(own.value, fitted.value) : 1,
);
const canZoom = computed(() => original.value > 1.01);
function reset() {
  zoom.value = noZoom;
  pull.value = { x: 0, y: 0 };
}
watch(run, reset);
watch(space, () => {
  zoom.value = clampZoom(zoom.value, fitted.value, view.value);
});
function zoomTo(scale: number, point?: { x: number; y: number }) {
  if (status.value !== 'ready' || !own.value) return;
  const at = point ?? { x: view.value.width / 2, y: view.value.height / 2 };
  const to = Math.min(scale, maxScale(own.value, fitted.value));
  zoom.value = clampZoom(
    zoomAt(zoom.value, Math.max(to, 1), at, fitted.value),
    fitted.value,
    view.value,
  );
}
function toggleZoom(point?: { x: number; y: number }) {
  if (zoomed.value) reset();
  else if (own.value)
    zoomTo(
      canZoom.value ? original.value : maxScale(own.value, fitted.value),
      point,
    );
}
function move(x: number, y: number) {
  const { scale, x: atX, y: atY } = zoom.value;
  zoom.value = clampZoom(
    { scale, x: atX + x, y: atY + y },
    fitted.value,
    view.value,
  );
}
const at = (event: { clientX: number; clientY: number }) => {
  const box = root.value!.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
};
function onWheel(event: WheelEvent) {
  const speed = event.ctrlKey ? 0.01 : event.deltaMode ? 0.05 : 0.002;
  moving.value = true;
  zoomTo(zoom.value.scale * Math.exp(-event.deltaY * speed), at(event));
}

const pointers = new Map<number, { x: number; y: number }>();
let start = { x: 0, y: 0 };
/** The pointer moved, so letting go of it is not a press. */
let dragged = false;
let axis: '' | 'x' | 'y' = '';
function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) return;
  if (!pointers.size) {
    dragged = false;
    axis = '';
    start = at(event);
  }
  pointers.set(event.pointerId, at(event));
  if (pointers.size > 1) {
    dragged = true;
    pull.value = { x: 0, y: 0 };
  }
}
function onPointerMove(event: PointerEvent) {
  const before = pointers.get(event.pointerId);
  if (!before) return;
  const now = at(event);
  if (pointers.size === 2) {
    const other = [...pointers].find(([id]) => id !== event.pointerId)![1];
    const far = (a: typeof now) => Math.hypot(a.x - other.x, a.y - other.y);
    const middle = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
    pointers.set(event.pointerId, now);
    moving.value = true;
    zoomTo((zoom.value.scale * far(now)) / Math.max(1, far(before)), middle);
    move((now.x - before.x) / 2, (now.y - before.y) / 2);
    return;
  }
  const x = now.x - start.x;
  const y = now.y - start.y;
  if (!dragged) {
    if (Math.hypot(x, y) < 8) return;
    dragged = true;
    axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  pointers.set(event.pointerId, now);
  moving.value = true;
  if (zoomed.value) move(now.x - before.x, now.y - before.y);
  else if (event.pointerType === 'mouse') return;
  else if (axis === 'x') pull.value = { x: many.value ? x : 0, y: 0 };
  else if (axis === 'y') pull.value = { x: 0, y: Math.max(0, y) };
}
function onPointerUp(event: PointerEvent) {
  if (!pointers.delete(event.pointerId) || pointers.size) return;
  moving.value = false;
  const { x, y } = pull.value;
  pull.value = { x: 0, y: 0 };
  if (event.type === 'pointercancel' || zoomed.value) return;
  if (Math.abs(x) > 40) step(x < 0 ? 1 : -1);
  else if (y > 80) close();
}
/** The last press on the picture, for a second one that follows. */
let pressed = { time: 0, x: 0, y: 0 };
function onPress(event: MouseEvent) {
  if (dragged) return;
  const point = at(event);
  const { height, width, x, y } = fitted.value;
  const beside =
    point.x < x || point.x > x + width || point.y < y || point.y > y + height;
  if (!zoomed.value && beside) return close();
  const { timeStamp: time } = event;
  const twice =
    time - pressed.time < 350 &&
    Math.hypot(point.x - pressed.x, point.y - pressed.y) < 30;
  pressed = { ...point, time: twice ? 0 : time };
  if (!twice) return;
  moving.value = false;
  toggleZoom(point);
}

const MOVE = 80;
const arrows: Record<string, [x: number, y: number]> = {
  ArrowDown: [0, -1],
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
};
function onKey(event: KeyboardEvent) {
  const arrow = arrows[event.key];
  if (!arrow || slots.default) return;
  if (zoomed.value) {
    moving.value = false;
    move(arrow[0] * MOVE, arrow[1] * MOVE);
  } else if (arrow[0]) step(-arrow[0]);
  else return;
  event.preventDefault();
}

// --- What a slideshow waits for ---
const hovered = ref(false);
const focused = ref(false);
function onFocusIn(event: FocusEvent) {
  focused.value = (event.target as Element).matches(':focus-visible');
}
watch(
  () => zoomed.value || hovered.value || focused.value,
  (now) => (held.value = now),
);

// --- The strip keeps the current picture in view ---
function reveal(behavior: ScrollBehavior = 'smooth') {
  const item = strip.value?.children[index.value] as HTMLElement | undefined;
  if (!strip.value || !item) return;
  strip.value.scrollTo({
    behavior,
    left: item.offsetLeft - (strip.value.clientWidth - item.offsetWidth) / 2,
  });
}
watch(index, () => reveal(), { flush: 'post' });
const thumbWidth = ({ ratio, size }: ViewerPicture) => {
  const proportions = ratio ?? (size ? size[0] / size[1] : 0);
  return proportions
    ? `${Math.min(112, Math.max(40, 56 * proportions))}px`
    : undefined;
};

let observer: ResizeObserver | undefined;
onMounted(() => {
  canFullscreen.value = document.fullscreenEnabled === true;
  document.addEventListener('fullscreenchange', onFullscreenChange);
  observer = new ResizeObserver(measure);
});
watch(stage, (now, before) => {
  if (before) observer?.unobserve(before);
  if (now) observer?.observe(now);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  document.removeEventListener('fullscreenchange', onFullscreenChange);
});
</script>

<template>
  <dialog
    ref="dialog"
    class="viewer-dialog"
    :aria-label="title"
    @cancel="onCancel"
    @close="close"
    @keydown="onKey"
  >
    <div
      v-if="open"
      ref="root"
      class="viewer"
      :class="{
        'viewer--content': $slots.default,
        'viewer--cutout': picture?.cutout,
        'viewer--many': many,
        'viewer--zoomed': zoomed,
      }"
      @focusin="onFocusIn"
      @focusout="focused = false"
    >
      <header class="viewer__head">
        <div class="viewer__words" aria-live="polite">
          <p class="viewer__name" :lang="picture?.lang">{{ title }}</p>
          <p class="viewer__source">
            <b v-if="many">{{ index + 1 }} / {{ pictures.length }}</b
            >{{ picture?.source ?? source }}
          </p>
        </div>
        <div class="viewer__buttons">
          <button
            v-if="playing !== undefined"
            type="button"
            class="viewer__button"
            :aria-label="playing ? app('viewer.pause') : app('viewer.play')"
            :title="playing ? app('viewer.pause') : app('viewer.play')"
            @click="playing = !playing"
          >
            <component
              :is="playing ? Pause : Play"
              :size="20"
              fill="currentColor"
              aria-hidden="true"
            />
          </button>
          <button
            v-if="canZoom || zoomed"
            type="button"
            class="viewer__button viewer__button--zoom"
            :aria-label="app('viewer.original')"
            :aria-pressed="zoomed"
            :disabled="status !== 'ready'"
            :title="zoomed ? app('viewer.fit') : app('viewer.original')"
            @click="((moving = false), toggleZoom())"
          >
            <component
              :is="zoomed ? ZoomOut : ZoomIn"
              :size="20"
              aria-hidden="true"
            />
          </button>
          <slot name="actions" />
          <button
            v-if="canFullscreen"
            type="button"
            class="viewer__button viewer__button--screen"
            :aria-label="app('viewer.screen')"
            :aria-pressed="fullscreen"
            :title="fullscreen ? app('viewer.window') : app('viewer.screen')"
            @click="toggleFullscreen"
          >
            <component
              :is="fullscreen ? Minimize : Maximize"
              :size="20"
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            class="viewer__button viewer__button--close"
            autofocus
            :aria-label="app('viewer.close')"
            :title="app('viewer.close')"
            @click="close"
          >
            <X :size="20" aria-hidden="true" />
          </button>
        </div>
      </header>
      <div
        ref="stage"
        class="viewer__stage"
        @click.self="$slots.default && close()"
      >
        <slot />
      </div>
      <template v-if="picture">
        <div
          class="viewer__layer"
          @click="onPress"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @wheel.prevent="onWheel"
        >
          <div
            :key="run"
            class="viewer__picture"
            :class="{
              'viewer__picture--moving': moving,
              'viewer__picture--stretched': picture.ratio,
            }"
            :style="{
              height: `${fitted.height}px`,
              left: `${fitted.x}px`,
              top: `${fitted.y}px`,
              transform: `translate(${zoom.x + pull.x}px, ${zoom.y + pull.y}px) scale(${zoom.scale})`,
              width: `${fitted.width}px`,
            }"
            @pointerenter="hovered = $event.pointerType === 'mouse'"
            @pointerleave="hovered = false"
          >
            <!-- What the page has of it already, until the original is there. -->
            <template v-if="status === 'waiting' && picture.preview">
              <img
                ref="under"
                :src="picture.preview"
                alt=""
                draggable="false"
                @load="onPreview"
              />
              <img
                v-if="picture.item?.preview"
                :src="picture.item.preview"
                alt=""
                class="viewer__item"
                draggable="false"
              />
            </template>
            <template v-if="picture.image && status !== 'failed'">
              <img
                ref="main"
                :src="picture.image"
                :alt="picture.name"
                :lang="picture.lang"
                class="viewer__original"
                :class="{ 'viewer__original--waiting': status === 'waiting' }"
                decoding="sync"
                draggable="false"
                @error="status = 'failed'"
                @load="onLoad"
              />
              <img
                v-if="picture.item?.image"
                ref="over"
                :src="picture.item.image"
                alt=""
                class="viewer__item"
                :class="{ 'viewer__original--waiting': status === 'waiting' }"
                decoding="sync"
                draggable="false"
                @error="status = 'failed'"
                @load="onLoad"
              />
            </template>
            <span
              v-if="status === 'waiting'"
              class="viewer__note"
              :class="{ 'viewer__note--corner': previewed }"
              role="status"
              ><span class="spin" aria-hidden="true" />{{
                app('pictureLoading')
              }}</span
            >
          </div>
        </div>
        <div v-if="status === 'failed'" class="viewer__failed" role="alert">
          <ImageOff :size="32" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ app('viewer.failed') }}</span>
          <button type="button" @click="attempt++">
            {{ app('viewer.retry') }}
          </button>
        </div>
      </template>
      <template v-if="many">
        <button
          type="button"
          class="viewer__button viewer__arrow viewer__arrow--prev"
          :aria-label="app('viewer.prev')"
          @click="step(-1)"
        >
          <ChevronLeft :size="24" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="viewer__button viewer__arrow viewer__arrow--next"
          :aria-label="app('viewer.next')"
          @click="step(1)"
        >
          <ChevronRight :size="24" aria-hidden="true" />
        </button>
        <div
          ref="strip"
          class="viewer__strip"
          role="group"
          :aria-label="app('viewer.run')"
        >
          <button
            v-for="(entry, n) in pictures"
            :key="entry.key"
            type="button"
            class="viewer__thumb"
            :class="{ 'viewer__thumb--stretched': entry.ratio }"
            :style="{ width: thumbWidth(entry) }"
            :aria-label="app('viewer.nth', { n: n + 1 })"
            :aria-current="n === index ? 'true' : undefined"
            @click="index = n"
          >
            <img
              v-if="entry.preview ?? entry.image"
              :src="(entry.preview ?? entry.image)!"
              alt=""
              class="pic pic--tint"
              draggable="false"
            />
            <img
              v-if="entry.item?.preview"
              :src="entry.item.preview"
              alt=""
              class="viewer__item"
              draggable="false"
            />
          </button>
        </div>
      </template>
    </div>
  </dialog>
</template>

<style scoped>
/* fixed-colour: dark in every theme, which shows pictures best; the parts lie
   on the pictures or on that ground. */
.viewer-dialog {
  --ground: #0b0809;
  --light: radial-gradient(closest-side, #5a4a4f, #2a2125 62%, #0b0809);
  --fade: linear-gradient(#0b0809d4, #0b080900);
  --on-ground: #fff;
  --quiet: #ffffffb8;
  --line: #ffffff66;
  --thumb: #ffffff14;
  --button: #ffffff1f;
  --button-hover: #ffffff3d;
  --button-on-picture: #0000008c;
  --pill: #1a1416cc;
  --ink: #1a1416;
  --halo: 0 0 3px #000, 0 1px 6px #000;
  position: fixed;
  inset: 0;
  width: 100%;
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  background: var(--ground);
  color: var(--on-ground);
}
.viewer {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  overflow: hidden;
  overscroll-behavior: contain;
  background: var(--ground);
  /* Quick presses on a button would select the words beside it. */
  user-select: none;
  -webkit-user-select: none;
}
.viewer__head {
  position: relative;
  z-index: 3;
  flex: none;
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 64px;
  padding: calc(8px + env(safe-area-inset-top, 0px))
    calc(12px + env(safe-area-inset-right, 0px)) 8px
    calc(20px + env(safe-area-inset-left, 0px));
  pointer-events: none;
}
.viewer__words {
  min-width: 0;
}
.viewer__words p {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.viewer__name {
  font-size: 16px;
  font-weight: 700;
  line-height: 24px;
}
.viewer__source {
  min-height: 20px;
  font-size: 13px;
  line-height: 20px;
  color: var(--quiet);
}
.viewer__source b {
  margin-right: 12px;
  font-weight: 500;
  color: var(--on-ground);
  font-variant-numeric: tabular-nums;
}
.viewer__buttons {
  flex: none;
  display: flex;
  gap: 8px;
  margin-left: auto;
}
.viewer__buttons > :deep(*) {
  pointer-events: auto;
}
.viewer :deep(.viewer__button) {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 99px;
  background: var(--button);
  color: var(--on-ground);
  cursor: pointer;
}
.viewer :deep(.viewer__button[aria-pressed='true']) {
  background: var(--on-ground);
  color: var(--ink);
}
.viewer :deep(.viewer__button:disabled) {
  opacity: 0.35;
  cursor: default;
}
.viewer :deep(button:focus-visible) {
  outline: 2px solid var(--on-ground);
  outline-offset: 2px;
}
@media (hover: hover) {
  .viewer :deep(.viewer__button:not(:disabled, [aria-pressed='true']):hover) {
    background: var(--button-hover);
  }
}
.viewer__stage {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 16px 16px;
}
.viewer--many .viewer__stage {
  padding: 0 72px;
}
.viewer--content .viewer__stage {
  padding-bottom: 0;
}
.viewer--cutout .viewer__stage {
  padding-block: 32px;
  background: var(--light);
}
/* Covers the window, so a zoomed picture has all of it. */
.viewer__layer {
  position: absolute;
  inset: 0;
  z-index: 1;
  touch-action: none;
}
.viewer__picture {
  position: absolute;
  transition: transform 0.2s;
}
.viewer__picture--moving {
  transition: none;
}
.viewer--zoomed .viewer__picture {
  cursor: grab;
}
.viewer--zoomed .viewer__picture:active {
  cursor: grabbing;
}
.viewer__picture img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.viewer__picture--stretched img {
  object-fit: fill;
}
.viewer__original--waiting {
  visibility: hidden;
}
/* On a shared package, as the game draws what it holds. */
.viewer__picture .viewer__item,
.viewer__thumb .viewer__item {
  position: absolute;
  inset: 66.5% auto auto 2.5%;
  width: 95%;
  height: auto;
  aspect-ratio: 1;
  transform: translateY(-50%);
  object-fit: contain;
}
/* The rule of the loading hints: not in the first 0.2s. */
.viewer__note {
  position: absolute;
  inset: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: fit-content;
  height: fit-content;
  margin: auto;
  padding: 8px 14px;
  border-radius: 999px;
  background: var(--pill);
  color: var(--on-ground);
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  white-space: nowrap;
  animation: viewer-note 0.2s step-end both;
}
.viewer__note--corner {
  inset: auto 12px 12px auto;
}
@keyframes viewer-note {
  from {
    visibility: hidden;
  }
  to {
    visibility: visible;
  }
}
.viewer__failed {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  font-size: 14px;
  line-height: 22px;
  color: var(--quiet);
  pointer-events: none;
}
.viewer__failed button {
  min-height: 40px;
  padding: 0 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: transparent;
  color: var(--on-ground);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  pointer-events: auto;
}
.viewer :deep(.viewer__arrow) {
  position: absolute;
  top: calc(50% - 8px);
  z-index: 2;
  width: 48px;
  height: 48px;
  transform: translateY(-50%);
}
.viewer__arrow--prev {
  left: calc(12px + env(safe-area-inset-left, 0px));
}
.viewer__arrow--next {
  right: calc(12px + env(safe-area-inset-right, 0px));
}
.viewer__strip {
  position: relative;
  z-index: 2;
  flex: none;
  display: flex;
  justify-content: safe center;
  gap: 10px;
  height: calc(80px + env(safe-area-inset-bottom, 0px));
  padding: 12px 16px;
  overflow-x: auto;
  scrollbar-width: none;
}
.viewer__thumb {
  position: relative;
  flex: none;
  height: 56px;
  min-width: 40px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: var(--thumb);
  overflow: hidden;
  opacity: 0.6;
  cursor: pointer;
}
.viewer__thumb img {
  display: block;
  width: 100%;
  max-width: 112px;
  height: 56px;
  object-fit: contain;
}
.viewer__thumb--stretched img {
  object-fit: fill;
}
.viewer__thumb[aria-current] {
  opacity: 1;
  box-shadow:
    0 0 0 2px var(--ground),
    0 0 0 4px var(--on-ground);
}
@media (hover: hover) {
  .viewer__thumb:hover {
    opacity: 1;
  }
}

/* Zoomed: the picture has the window, with the name and buttons on it. */
.viewer--zoomed .viewer__arrow,
.viewer--zoomed .viewer__strip {
  visibility: hidden;
}
.viewer--zoomed .viewer__head {
  background: var(--fade);
}
.viewer--zoomed .viewer__words p {
  color: var(--on-ground);
  text-shadow: var(--halo);
}
.viewer--zoomed :deep(.viewer__button:not([aria-pressed='true'])) {
  background: var(--button-on-picture);
}
.viewer--zoomed.viewer--cutout {
  background: var(--light);
}
.viewer--zoomed .viewer__stage {
  background: none;
}

@media (max-width: 640px) {
  .viewer__head {
    gap: 8px;
    min-height: 56px;
    padding: calc(6px + env(safe-area-inset-top, 0px)) 8px 6px 16px;
  }
  .viewer__name {
    font-size: 15px;
    line-height: 22px;
  }
  .viewer__source {
    min-height: 18px;
    font-size: 12px;
    line-height: 18px;
  }
  .viewer__buttons {
    gap: 4px;
  }
  .viewer .viewer__button--screen {
    display: none;
  }
  .viewer__stage,
  .viewer--many .viewer__stage {
    padding: 0;
  }
  .viewer--cutout .viewer__stage {
    padding: 20px;
  }
  .viewer :deep(.viewer__arrow) {
    width: 44px;
    height: 44px;
    background: var(--button-on-picture);
  }
  .viewer__arrow--prev {
    left: 8px;
  }
  .viewer__arrow--next {
    right: 8px;
  }
  .viewer__strip {
    height: calc(72px + env(safe-area-inset-bottom, 0px));
    padding: 8px 12px;
  }
}
/* A phone on its side: the picture has the full height. */
@media (max-height: 500px) and (orientation: landscape) {
  .viewer__head {
    position: absolute;
    inset: 0 0 auto;
    padding-bottom: 24px;
    background: var(--fade);
  }
  .viewer__words p {
    color: var(--on-ground);
    text-shadow: var(--halo);
  }
  .viewer--content .viewer__head {
    background: none;
  }
  .viewer--content .viewer__words {
    opacity: 0;
  }
  .viewer :deep(.viewer__button:not([aria-pressed='true'])) {
    background: var(--button-on-picture);
  }
  .viewer .viewer__button--screen,
  .viewer__strip {
    display: none;
  }
  .viewer .viewer__stage {
    padding: 0;
  }
  .viewer--cutout .viewer__stage {
    padding: 16px;
  }
  .viewer :deep(.viewer__arrow) {
    top: 50%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .viewer__picture {
    transition: none;
  }
}
</style>

<style>
/* The page behind the viewer does not scroll. */
html:has(.viewer-dialog[open]) {
  overflow: hidden;
}
</style>
