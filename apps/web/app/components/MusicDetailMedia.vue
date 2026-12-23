<script setup lang="ts">
import type { MusicMedia } from '@holodori/game-data/model/music';

import { useAssetUrl } from '~/utils/game-assets';
import { slidePreviews } from '~/utils/music-detail';

type Tab = 'live' | 'mv' | 'slides';

/**
 * The MV section (P2MusicDetail 8): tabs for the in-game MV, the slideshow
 * and the live video, only those the song has. The videos are silent; the
 * song's audio plays with them. Under the MV tab, four slides and "N in
 * all" open the slideshow at that picture.
 */
const props = defineProps<{
  audio: null | string;
  /** Song length, seconds. */
  length: number;
  media: MusicMedia;
  musicId: string;
  title: string;
}>();
const d = useMusicDetailText();
const asset = useAssetUrl();

const tabs = computed(() => {
  const list: { key: Tab; label: string }[] = [];
  if (props.media.mv) list.push({ key: 'mv', label: d('media.mv') });
  if (props.media.slides.length)
    list.push({ key: 'slides', label: d('media.slides') });
  if (props.media.live) list.push({ key: 'live', label: d('media.live') });
  return list;
});
const tab = ref<Tab>(tabs.value[0]?.key ?? 'mv');
const slideIndex = ref(0);
watch(
  () => props.musicId,
  () => {
    tab.value = tabs.value[0]?.key ?? 'mv';
    slideIndex.value = 0;
  },
);

const slides = computed(() =>
  props.media.slides.map((slide) => ({
    image: asset(slide.image),
    thumbnail: asset(slide.thumbnail),
  })),
);
const previews = computed(() =>
  slidePreviews(slides.value.length).map((index) => ({
    index,
    src: slides.value[index]?.thumbnail ?? null,
  })),
);
function openSlide(index: number) {
  slideIndex.value = index;
  tab.value = 'slides';
}

// Arrow keys move between the tabs (WAI tabs pattern).
const tabRefs = ref<HTMLButtonElement[]>([]);
function onTabKey(event: KeyboardEvent, index: number) {
  const step =
    event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  event.preventDefault();
  const next = (index + step + tabs.value.length) % tabs.value.length;
  tab.value = tabs.value[next]!.key;
  tabRefs.value[next]?.focus();
}
</script>

<template>
  <section v-if="tabs.length" class="media" aria-labelledby="music-media-title">
    <h2 id="music-media-title">{{ d('media.title') }}</h2>
    <div class="media__body">
      <div v-if="tabs.length > 1" class="media__tabs" role="tablist">
        <button
          v-for="(item, index) in tabs"
          :id="`music-media-tab-${item.key}`"
          :key="item.key"
          ref="tabRefs"
          type="button"
          role="tab"
          class="media__tab"
          :aria-selected="tab === item.key"
          :aria-controls="`music-media-panel-${item.key}`"
          :tabindex="tab === item.key ? 0 : -1"
          @click="tab = item.key"
          @keydown="onTabKey($event, index)"
        >
          {{ item.label }}
        </button>
      </div>
      <div
        :id="`music-media-panel-${tab}`"
        :role="tabs.length > 1 ? 'tabpanel' : undefined"
        :aria-labelledby="
          tabs.length > 1 ? `music-media-tab-${tab}` : undefined
        "
        class="media__panel"
      >
        <template v-if="tab === 'mv' && media.mv">
          <MusicDetailMovie
            :key="`mv-${musicId}`"
            :audio="audio"
            :label="d('media.alt', { title })"
            :length="length"
            :music-id="musicId"
            owner="mv"
            :poster="asset(media.mv.thumbnail)"
            :video="asset(media.mv.video)"
          />
          <div v-if="previews.length" class="media__previews">
            <button
              v-for="preview in previews"
              :key="preview.index"
              type="button"
              class="media__preview"
              :aria-label="d('slides.nth', { n: preview.index + 1 })"
              @click="openSlide(preview.index)"
            >
              <img
                v-if="preview.src"
                :src="preview.src"
                alt=""
                class="pic pic--icon"
                loading="lazy"
                decoding="async"
              />
            </button>
            <button type="button" class="media__total" @click="openSlide(0)">
              {{ d('media.slidesTotal', { n: slides.length }) }}
            </button>
          </div>
        </template>
        <MusicDetailSlides
          v-else-if="tab === 'slides'"
          v-model:index="slideIndex"
          :slides="slides"
          :title="title"
        />
        <MusicDetailMovie
          v-else-if="tab === 'live' && media.live"
          :key="`live-${musicId}`"
          :audio="audio"
          :label="d('media.altLive', { title })"
          :length="length"
          :music-id="musicId"
          owner="live"
          :poster="asset(media.live.thumbnail)"
          :video="asset(media.live.video)"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.media {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.media h2 {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
}
.media__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 800px;
  min-width: 0;
}
.media__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.media__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.media__tab {
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.media__tab[aria-selected='true'] {
  border-color: var(--brand-muted);
  background: var(--brand-subtle);
  color: var(--text-brand);
}
@media (hover: hover) {
  .media__tab[aria-selected='false']:hover {
    background: var(--surface-sunken);
  }
}
.media__tab:focus-visible,
.media__preview:focus-visible,
.media__total:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.media__previews {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  scrollbar-width: thin;
  padding-bottom: 2px;
}
.media__preview {
  flex: none;
  width: 160px;
  height: 90px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  overflow: hidden;
  background: var(--surface-sunken);
  cursor: pointer;
}
.media__preview img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.15s;
}
@media (hover: hover) {
  .media__preview:hover img {
    transform: scale(1.04);
  }
  .media__total:hover {
    color: var(--text-brand);
  }
}
.media__total {
  flex: none;
  align-self: center;
  padding: 0 4px;
  border: 0;
  background: none;
  color: var(--text-muted);
  font: inherit;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}
@media (max-width: 640px) {
  .media__preview {
    width: 128px;
    height: 72px;
  }
}
</style>
