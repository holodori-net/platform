<script setup lang="ts">
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Pause,
  Play,
  X,
} from '@lucide/vue';

/**
 * The MV slideshow (P2MusicDetailStates 7): a 16:9 stage with arrows and
 * "n / N", turning every 4 s while nothing holds it, a thumbnail strip, and
 * a full-screen viewer. The stage shows the blurred thumbnail until the
 * full image arrives.
 */
const props = defineProps<{
  slides: { image: null | string; thumbnail: null | string }[];
  title: string;
}>();
const index = defineModel<number>('index', { default: 0 });
const d = useMusicDetailText();

const INTERVAL = 4000;
const count = computed(() => props.slides.length);
const current = computed(() => props.slides[index.value]);

function go(next: number) {
  if (!count.value) return;
  index.value = (next + count.value) % count.value;
}
const prev = () => go(index.value - 1);
const next = () => go(index.value + 1);

// --- The full image: loading, loaded, failed; neighbours are fetched too ---
const loaded = reactive(new Set<string>());
const failed = reactive(new Set<string>());
const attempt = ref(0);
const shownImage = computed(() => current.value?.image ?? null);
const imageState = computed(() => {
  const src = shownImage.value;
  if (!src) return 'failed';
  if (failed.has(src)) return 'failed';
  return loaded.has(src) ? 'loaded' : 'loading';
});
function preload(src: null | string | undefined) {
  if (!import.meta.client || !src || loaded.has(src)) return;
  const img = new Image();
  img.onload = () => {
    loaded.add(src);
    failed.delete(src);
  };
  img.onerror = () => failed.add(src);
  img.src = src;
}
watch(
  [index, attempt],
  () => {
    preload(props.slides[index.value]?.image);
    preload(props.slides[(index.value + 1) % count.value]?.image);
    preload(props.slides[(index.value - 1 + count.value) % count.value]?.image);
  },
  { immediate: true },
);
function retry() {
  const src = shownImage.value;
  if (!src) return;
  failed.delete(src);
  attempt.value++;
}

// --- Autoplay: on unless paused, held (image hover or keyboard focus),
// offscreen, hidden or the reader asked for less motion ---
const playing = ref(true);
const hovered = ref(false);
const focused = ref(false);
const visible = ref(false);
const reduced = ref(false);
const pageVisible = ref(true);
const viewerOpen = ref(false);
const root = ref<HTMLElement>();
const autoplay = computed(
  () =>
    playing.value &&
    !reduced.value &&
    pageVisible.value &&
    (viewerOpen.value || (visible.value && !hovered.value && !focused.value)),
);
let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  [autoplay, index],
  () => {
    clearTimeout(timer);
    if (autoplay.value) timer = setTimeout(next, INTERVAL);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(timer));

onMounted(() => {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  reduced.value = motion.matches;
  motion.addEventListener('change', (event) => (reduced.value = event.matches));
  const observer = new IntersectionObserver(
    ([entry]) => (visible.value = !!entry?.isIntersecting),
    { threshold: 0.3 },
  );
  if (root.value) observer.observe(root.value);
  const onVisibility = () =>
    (pageVisible.value = document.visibilityState === 'visible');
  document.addEventListener('visibilitychange', onVisibility);
  onBeforeUnmount(() => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
  });
});

// Only the image holds it on hover, so the play button and the strip
// don't stop what they start, and only keyboard focus holds it: a click
// leaves focus on a button, which would hold it until the next click.
function onFocusIn(event: FocusEvent) {
  focused.value = (event.target as Element).matches(':focus-visible');
}
function onFocusOut(event: FocusEvent) {
  const to = event.relatedTarget as Node | null;
  if (!to || !root.value?.contains(to)) focused.value = false;
}

// --- The thumbnail strips keep the current one in view, sideways only ---
const strip = ref<HTMLElement>();
const viewerStrip = ref<HTMLElement>();
function reveal(container: HTMLElement | undefined) {
  const item = container?.children[index.value] as HTMLElement | undefined;
  if (!container || !item) return;
  const left = item.offsetLeft - container.offsetLeft;
  const right = left + item.offsetWidth;
  if (left < container.scrollLeft)
    container.scrollTo({ behavior: 'smooth', left: left - 8 });
  else if (right > container.scrollLeft + container.clientWidth)
    container.scrollTo({
      behavior: 'smooth',
      left: right - container.clientWidth + 8,
    });
}
watch(index, () =>
  nextTick(() => {
    reveal(strip.value);
    reveal(viewerStrip.value);
  }),
);

// --- Swipes on the stage (touch) ---
let swipe: null | { x: number; y: number } = null;
function onPointerDown(event: PointerEvent) {
  if (event.pointerType === 'mouse') return;
  swipe = { x: event.clientX, y: event.clientY };
}
function onPointerUp(event: PointerEvent) {
  if (!swipe) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5)
    if (dx < 0) next();
    else prev();
}

// --- The full-screen viewer, a modal dialog ---
const viewer = ref<HTMLDialogElement>();
function openViewer() {
  viewer.value?.showModal();
  viewerOpen.value = true;
  nextTick(() => reveal(viewerStrip.value));
}
function closeViewer() {
  viewer.value?.close();
}
function onViewerKey(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    prev();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    next();
  }
}
</script>

<template>
  <div ref="root" class="slides" @focusin="onFocusIn" @focusout="onFocusOut">
    <div
      class="slides__stage"
      @pointerenter="hovered = $event.pointerType === 'mouse'"
      @pointerleave="hovered = false"
      @pointerdown="onPointerDown"
      @pointerup="onPointerUp"
      @pointercancel="swipe = null"
    >
      <img
        v-if="current?.thumbnail && imageState !== 'loaded'"
        :src="current.thumbnail"
        alt=""
        class="slides__blur"
        :class="{ 'slides__blur--failed': imageState === 'failed' }"
      />
      <button
        v-if="imageState === 'loaded'"
        type="button"
        class="slides__open"
        :aria-label="d('slides.fullscreen')"
        @click="openViewer"
      >
        <img
          :src="shownImage!"
          :alt="d('slides.alt', { n: index + 1, title })"
          class="slides__image"
          draggable="false"
        />
      </button>
      <span
        v-if="imageState === 'loading'"
        role="status"
        class="slides__pill slides__pill--center"
        ><span class="slides__spin" />{{ d('slides.loading') }}</span
      >
      <span
        v-else-if="imageState === 'failed'"
        role="alert"
        class="slides__pill slides__pill--corner"
        >{{ d('slides.failed')
        }}<button type="button" class="slides__retry" @click="retry">
          {{ d('retry') }}
        </button></span
      >
      <button
        type="button"
        class="slides__arrow slides__arrow--prev"
        :aria-label="d('slides.prev')"
        @click="prev"
      >
        <ChevronLeft :size="20" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="slides__arrow slides__arrow--next"
        :aria-label="d('slides.next')"
        @click="next"
      >
        <ChevronRight :size="20" aria-hidden="true" />
      </button>
      <span class="slides__count" aria-live="polite"
        >{{ index + 1 }} / {{ count }}</span
      >
    </div>
    <div class="slides__bar">
      <button
        type="button"
        class="slides__btn"
        :aria-pressed="playing"
        :aria-label="playing ? d('slides.pause') : d('slides.resume')"
        @click="playing = !playing"
      >
        <Pause
          v-if="playing"
          :size="16"
          aria-hidden="true"
          fill="currentColor"
        />
        <Play v-else :size="16" aria-hidden="true" fill="currentColor" />
        <span class="slides__btn-text">{{
          playing ? d('slides.autoplay') : d('slides.paused')
        }}</span>
      </button>
      <span class="slides__every"
        ><span class="slides__every-long">{{ d('slides.every') }}</span
        ><span class="slides__every-short">{{
          d('slides.everyShort')
        }}</span></span
      >
      <button
        type="button"
        class="slides__btn slides__btn--end"
        :aria-label="d('slides.fullscreen')"
        @click="openViewer"
      >
        <Maximize :size="16" aria-hidden="true" />
        <span class="slides__btn-text">{{ d('slides.fullscreen') }}</span>
      </button>
    </div>
    <div ref="strip" class="slides__strip">
      <button
        v-for="(slide, n) in slides"
        :key="n"
        type="button"
        class="slides__thumb"
        :aria-label="d('slides.nth', { n: n + 1 })"
        :aria-current="n === index ? 'true' : undefined"
        @click="index = n"
      >
        <img
          v-if="slide.thumbnail"
          :src="slide.thumbnail"
          alt=""
          class="pic pic--icon"
          loading="lazy"
          width="104"
          height="58"
        />
      </button>
    </div>
    <dialog
      ref="viewer"
      class="slides-viewer"
      :aria-label="d('slides.label', { title })"
      @close="viewerOpen = false"
      @keydown="onViewerKey"
      @click.self="closeViewer"
    >
      <div v-if="viewerOpen" class="slides-viewer__body">
        <div class="slides-viewer__head">
          <span class="slides-viewer__title">{{ title }}</span>
          <span class="slides-viewer__count"
            >{{ index + 1 }} / {{ count }}</span
          >
          <span class="slides-viewer__tools">
            <button
              type="button"
              class="slides-viewer__round"
              :aria-pressed="playing"
              :aria-label="playing ? d('slides.pause') : d('slides.resume')"
              @click="playing = !playing"
            >
              <Pause
                v-if="playing"
                :size="16"
                aria-hidden="true"
                fill="currentColor"
              />
              <Play v-else :size="16" aria-hidden="true" fill="currentColor" />
            </button>
            <button
              type="button"
              class="slides-viewer__round"
              :aria-label="d('slides.close')"
              @click="closeViewer"
            >
              <X :size="18" aria-hidden="true" />
            </button>
          </span>
        </div>
        <div
          class="slides-viewer__stage"
          @pointerdown="onPointerDown"
          @pointerup="onPointerUp"
          @pointercancel="swipe = null"
        >
          <img
            v-if="imageState === 'loaded'"
            :src="shownImage!"
            :alt="d('slides.alt', { n: index + 1, title })"
            class="slides-viewer__image"
          />
          <img
            v-else-if="current?.thumbnail"
            :src="current.thumbnail"
            alt=""
            class="slides-viewer__image slides-viewer__image--blur"
          />
          <span
            v-if="imageState === 'loading'"
            role="status"
            class="slides__pill slides__pill--center"
            ><span class="slides__spin" />{{ d('slides.loading') }}</span
          >
          <span
            v-else-if="imageState === 'failed'"
            role="alert"
            class="slides__pill slides__pill--center"
            >{{ d('slides.failed')
            }}<button type="button" class="slides__retry" @click="retry">
              {{ d('retry') }}
            </button></span
          >
          <button
            type="button"
            class="slides-viewer__arrow slides-viewer__arrow--prev"
            :aria-label="d('slides.prev')"
            @click="prev"
          >
            <ChevronLeft :size="24" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="slides-viewer__arrow slides-viewer__arrow--next"
            :aria-label="d('slides.next')"
            @click="next"
          >
            <ChevronRight :size="24" aria-hidden="true" />
          </button>
        </div>
        <div ref="viewerStrip" class="slides-viewer__strip">
          <button
            v-for="(slide, n) in slides"
            :key="n"
            type="button"
            class="slides-viewer__thumb"
            :aria-label="d('slides.nth', { n: n + 1 })"
            :aria-current="n === index ? 'true' : undefined"
            @click="index = n"
          >
            <img
              v-if="slide.thumbnail"
              :src="slide.thumbnail"
              alt=""
              width="96"
              height="54"
            />
          </button>
        </div>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.slides {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.slides__stage {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 14px;
  overflow: hidden;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #000;
  touch-action: pan-y pinch-zoom;
}
.slides__open {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: none;
  cursor: zoom-in;
}
.slides__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  user-select: none;
}
.slides__blur {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(6px);
  opacity: 0.7;
  transform: scale(1.05);
}
.slides__blur--failed {
  opacity: 0.5;
}
.slides__pill {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-radius: 999px;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #000000a6;
  color: #fff;
}
.slides__pill--center {
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  min-height: 40px;
  padding: 0 14px;
  font-size: 13px;
}
.slides__pill--corner {
  left: 8px;
  bottom: 8px;
  min-height: 32px;
  padding: 0 6px 0 10px;
  font-size: 12px;
}
.slides__retry {
  min-height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-brand);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.slides__spin {
  flex: none;
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: slides-spin 0.8s linear infinite;
}
@keyframes slides-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .slides__spin {
    animation: none;
  }
}
.slides__arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 999px;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #000000a6;
  color: #fff;
  cursor: pointer;
}
.slides__arrow--prev {
  left: 10px;
}
.slides__arrow--next {
  right: 10px;
}
.slides__count {
  position: absolute;
  right: 10px;
  top: 10px;
  padding: 2px 8px;
  border-radius: 6px;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #000000a6;
  color: #fff;
  font-size: 12px;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
}
.slides__arrow:focus-visible,
.slides__open:focus-visible,
.slides__retry:focus-visible {
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  outline: 2px solid #fff;
  outline-offset: -4px;
}
.slides__bar {
  display: flex;
  align-items: center;
  gap: 8px;
}
.slides__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  cursor: pointer;
}
.slides__btn--end {
  margin-left: auto;
}
.slides__btn:focus-visible,
.slides__thumb:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
@media (hover: hover) {
  .slides__btn:hover {
    border-color: var(--border-control);
  }
}
.slides__every {
  font-size: 12px;
  color: var(--text-muted);
}
.slides__every-short {
  display: none;
}
.slides__strip {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 4px 4px 8px;
  max-width: 100%;
  min-width: 0;
}
.slides__thumb {
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 8px;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #000;
  cursor: pointer;
}
.slides__thumb img {
  display: block;
  width: 104px;
  height: 58px;
  border-radius: 8px;
  object-fit: cover;
  opacity: 0.78;
}
html[data-pictures] .slides__thumb img:not([data-loaded]) {
  opacity: 1;
}
.slides__thumb[aria-current='true'] {
  box-shadow:
    0 0 0 2px var(--canvas),
    0 0 0 4px var(--text-brand);
}
.slides__thumb[aria-current='true'] img {
  opacity: 1;
}
@media (max-width: 640px) {
  .slides__arrow {
    width: 36px;
    height: 36px;
  }
  .slides__btn {
    width: 40px;
    height: 40px;
    padding: 0;
  }
  .slides__btn-text,
  .slides__every-long {
    display: none;
  }
  .slides__every-short {
    display: inline;
  }
}

/* The full-screen viewer. */
.slides-viewer {
  width: 100vw;
  max-width: 100vw;
  height: 100dvh;
  max-height: 100dvh;
  margin: 0;
  padding: 0;
  border: 0;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #0b0809f2;
  color: #fff;
}
.slides-viewer::backdrop {
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #0b0809cc;
}
.slides-viewer__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  padding: 14px 16px 16px;
}
.slides-viewer__head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.slides-viewer__title {
  min-width: 0;
  overflow: hidden;
  font-size: 14px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.slides-viewer__count {
  flex: none;
  font-size: 13px;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  color: #ffffffb3;
  font-variant-numeric: tabular-nums;
}
.slides-viewer__tools {
  display: inline-flex;
  gap: 8px;
  margin-left: auto;
}
.slides-viewer__round {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 999px;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #ffffff1f;
  color: #fff;
  cursor: pointer;
}
.slides-viewer__stage {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: pan-y pinch-zoom;
}
/* As large as fits, but never past the image's own 2048×1152. */
.slides-viewer__image {
  display: block;
  max-width: min(100%, 2048px);
  max-height: min(100%, 1152px);
  aspect-ratio: 16 / 9;
  object-fit: contain;
  border-radius: 6px;
}
.slides-viewer__image--blur {
  width: min(100%, 960px);
  filter: blur(6px);
  opacity: 0.6;
}
.slides-viewer__arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border: 0;
  border-radius: 999px;
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  background: #ffffff1f;
  color: #fff;
  cursor: pointer;
}
.slides-viewer__arrow--prev {
  left: 16px;
}
.slides-viewer__arrow--next {
  right: 16px;
}
.slides-viewer__strip {
  display: flex;
  gap: 10px;
  justify-content: safe center;
  overflow-x: auto;
  padding: 4px 4px 6px;
}
.slides-viewer__thumb {
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  cursor: pointer;
}
.slides-viewer__thumb img {
  display: block;
  width: 96px;
  height: 54px;
  border-radius: 6px;
  object-fit: cover;
  opacity: 0.55;
}
.slides-viewer__thumb[aria-current='true'] img {
  opacity: 1;
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow:
    0 0 0 2px #0b0809,
    0 0 0 4px #fff;
}
.slides-viewer button:focus-visible {
  /* fixed-colour: drawn over the pictures, the same in every theme. */
  outline: 2px solid #fff;
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .slides-viewer__body {
    padding: 10px 8px 12px;
  }
  .slides-viewer__arrow {
    width: 40px;
    height: 40px;
  }
  .slides-viewer__arrow--prev {
    left: 4px;
  }
  .slides-viewer__arrow--next {
    right: 4px;
  }
}
</style>
