<script setup lang="ts">
import { ExternalLink, ImageOff } from '@lucide/vue';

import type { MusicItem } from '~/utils/music';
import type { ViewerPicture } from '~/utils/picture-viewer';
import type { MusicMessageKey } from '@holodori/og/music-messages';

import { gameLanguageTags } from '~/utils/locales';
import { formatBpm } from '~/utils/music';

/**
 * The top of the song page (P2MusicDetail 1–4): the jacket (640 thumbnail,
 * opens the 2048 original in the viewer) and the chorus preview on the left; reading,
 * title, singers, tags with the share menu, the credits and unlock table
 * and the official MV link on the right. On a phone everything stacks.
 */
const props = defineProps<{
  audio: null | string;
  /** Members by id: name, avatar URL and colour. */
  members: Record<
    string,
    { color: null | string; icon: null | string; name: string }
  >;
  music: MusicItem;
}>();
const d = useMusicDetailText();
const text = useMusicText();
const { game, path } = useSite();
const asset = useAssetUrl();
const lang = computed(() => gameLanguageTags[game.value]);

const jacket = computed(() => asset(props.music.images.jacketThumbnail));
const jacketFull = computed(() => asset(props.music.images.jacket));
const jacketBroken = ref(false);
const jacketOpen = ref(false);
const jacketPictures = computed<ViewerPicture[]>(() => [
  {
    image: jacketFull.value ?? jacket.value,
    key: props.music.id,
    lang: lang.value,
    name: props.music.title,
    preview: jacket.value,
    size: [2048, 2048],
    source: d('jacket'),
  },
]);
watch(
  () => props.music.id,
  () => (jacketBroken.value = false),
);

const singers = computed(() =>
  props.music.characterIds.map((id) => ({
    id,
    ...(props.members[id] ?? { color: null, icon: null, name: id }),
  })),
);
/** The Japanese title, when the shown one differs. */
const originalTitle = computed(() =>
  props.music.titleJa !== props.music.title ? props.music.titleJa : null,
);
const bpm = computed(() => {
  const value = props.music.bpm;
  if (!value) return null;
  // A tempo that only drifts (within ±5 %) is "≈190" (P2MusicDetailStates 3).
  if (!value.variable && value.max - value.min > 0.5)
    return `BPM ≈${Math.round(value.main)}`;
  return formatBpm(value);
});

const mvKinds = computed(() => {
  const kinds: string[] = [];
  if (props.music.mv.mv) kinds.push(text('mv.mv'));
  if (props.music.mv.slides) kinds.push(text('mv.slides'));
  if (props.music.mv.live) kinds.push(text('mv.live'));
  return kinds.length ? kinds.join('・') : d('info.mvNone');
});

interface Row {
  key: string;
  label: string;
  /** A second, smaller line (the unlock condition). */
  note?: null | string;
  /** Game text, written in the game's language. */
  game?: boolean;
  pre?: boolean;
  time?: string;
  value: string;
}
const credit = (value: null | string) => value ?? '—';
const leftRows = computed<Row[]>(() => [
  {
    game: true,
    key: 'lyricist',
    label: text('credits.lyricist'),
    value: credit(props.music.credits.lyricist),
  },
  {
    game: true,
    key: 'composer',
    label: text('credits.composer'),
    value: credit(props.music.credits.composer),
  },
  {
    game: true,
    key: 'arranger',
    label: text('credits.arranger'),
    value: credit(props.music.credits.arranger),
  },
  {
    key: 'obtain',
    label: text('info.obtain'),
    note: props.music.unlock,
    value: text(`obtain.${props.music.obtain}` as MusicMessageKey),
  },
]);
const rightRows = computed<Row[]>(() => [
  props.music.atLaunch || !props.music.releasedAt
    ? {
        key: 'released',
        label: text('info.releasedAt'),
        value: text('info.atLaunch'),
      }
    : {
        key: 'released',
        label: text('info.releasedAt'),
        time: props.music.releasedAt,
        value: '',
      },
  { key: 'mv', label: text('info.mv'), value: mvKinds.value },
  {
    key: 'streaming',
    label: text('info.streaming'),
    value: text(
      props.music.streamingMute ? 'streaming.muted' : 'streaming.normal',
    ),
  },
  ...(props.music.copyright
    ? [
        {
          game: true,
          key: 'copyright',
          label: text('info.copyright'),
          pre: true,
          value: props.music.copyright,
        },
      ]
    : []),
]);
</script>

<template>
  <div class="music-hero">
    <div class="music-hero__media">
      <button
        v-if="jacket && !jacketBroken"
        type="button"
        class="music-hero__jacket-open"
        aria-haspopup="dialog"
        :aria-label="d('jacket.open')"
        @click="jacketOpen = true"
      >
        <img
          v-img-error="() => (jacketBroken = true)"
          :src="jacket"
          :alt="d('jacket.alt', { title: music.title })"
          class="music-hero__jacket pic"
          width="640"
          height="640"
        />
      </button>
      <div v-else class="music-hero__jacket music-hero__jacket--empty">
        <ImageOff :size="28" aria-hidden="true" />
      </div>
      <PictureViewer v-model:open="jacketOpen" :pictures="jacketPictures" />
      <MusicDetailChorus
        v-if="audio && music.chorus"
        :audio="audio"
        :chorus="music.chorus"
        :music-id="music.id"
      />
    </div>
    <div class="music-hero__main">
      <div class="music-hero__titles">
        <span class="music-hero__ruby" lang="ja">{{ music.titleRubyJa }}</span>
        <h1 :lang="lang">{{ music.title }}</h1>
        <span v-if="originalTitle" class="music-hero__original" lang="ja">{{
          originalTitle
        }}</span>
      </div>
      <div v-if="singers.length" class="music-hero__singers">
        <NuxtLink
          v-for="singer in singers"
          :key="singer.id"
          :to="path(`/members/${singer.id}`)"
          class="music-hero__singer"
          :lang="lang"
          ><MemberFace
            :color="singer.color"
            :icon="singer.icon"
            :name="singer.name"
            :size="28"
          />{{ singer.name }}</NuxtLink
        >
      </div>
      <div v-else-if="music.singer" class="music-hero__singers">
        <span class="music-hero__singer music-hero__singer--plain">{{
          music.singer
        }}</span>
      </div>
      <div class="music-hero__tags">
        <MusicCategoryPill
          :category="music.category"
          class="music-hero__pill"
        />
        <MusicLengthPill :seconds="music.length" class="music-hero__pill" />
        <span v-if="bpm" class="music-hero__bpm">{{ bpm }}</span>
        <CardShareMenu class="music-hero__share" />
      </div>
      <div class="music-hero__info">
        <div
          v-for="(column, n) in [leftRows, rightRows]"
          :key="n"
          class="music-hero__column"
        >
          <div v-for="row in column" :key="row.key" class="music-hero__row">
            <span class="music-hero__label">{{ row.label }}</span>
            <span
              class="music-hero__value"
              :class="{ 'music-hero__value--pre': row.pre }"
              :lang="row.game ? lang : undefined"
              ><SiteTime v-if="row.time" :datetime="row.time" /><template
                v-else
                >{{ row.value }}</template
              ><span v-if="row.note" class="music-hero__note" :lang="lang">{{
                row.note
              }}</span></span
            >
          </div>
        </div>
      </div>
      <a
        v-if="music.youtubeUrl"
        :href="music.youtubeUrl"
        target="_blank"
        rel="noopener"
        class="music-hero__youtube"
        >{{ d('info.youtube') }}<ExternalLink :size="14" aria-hidden="true"
      /></a>
    </div>
  </div>
</template>

<style scoped>
.music-hero {
  display: grid;
  grid-template-columns: 360px minmax(0, 1fr);
  gap: 40px;
  align-items: start;
}
.music-hero__media {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.music-hero__jacket-open {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: none;
  cursor: zoom-in;
}
.music-hero__jacket-open:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 3px;
}
.music-hero__jacket {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  border-radius: 16px;
  object-fit: cover;
  background: var(--surface-sunken);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow:
    0 1px 2px #0000000f,
    0 8px 24px #2a161a24;
}
.music-hero__jacket--empty {
  display: grid;
  place-items: center;
  color: var(--text-muted);
}
.music-hero__main {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.music-hero__titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.music-hero__ruby {
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.music-hero__titles h1 {
  margin: 0;
  font-size: 34px;
  line-height: 42px;
  overflow-wrap: anywhere;
}
.music-hero__original {
  font-size: 15px;
  line-height: 22px;
  color: var(--text-muted);
}
.music-hero__singers {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.music-hero__singer {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 12px 0 4px;
  border-radius: 999px;
  background: var(--brand-subtle);
  color: var(--text-brand);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
/* A group credit with no member pages (the "all" songs): no avatar. */
.music-hero__singer--plain {
  padding: 0 12px;
}
@media (hover: hover) {
  a.music-hero__singer:hover {
    text-decoration: underline;
  }
}
.music-hero__singer:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.music-hero__tags {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
/* The hero's pills are a size up from the list's (P2MusicDetail 3). */
.music-hero__pill {
  height: 30px;
  padding: 0 12px;
  font-size: 15px;
}
.music-hero__pill.music-category {
  padding: 0 12px 0 9px;
  font-size: 14px;
}
.music-hero__pill :deep(.music-category__disc) {
  width: 15px;
  height: 15px;
}
.music-hero__pill :deep(img) {
  width: 16px;
  height: 16px;
}
.music-hero__bpm {
  padding-left: 2px;
  font-size: 15px;
  line-height: 22px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.music-hero__share {
  margin-left: auto;
}
@media (max-width: 640px) {
  .music-hero__share {
    margin: 0 0 0 auto;
  }
  .music-hero__share :deep(.share-menu__button) {
    width: auto;
    min-height: 32px;
    padding: 0 0 0 10px;
  }
  .music-hero__share :deep(.share-menu__label) {
    display: inline;
  }
}
/* Two columns of label/value rows; the labels size to their text. */
.music-hero__info {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 32px;
}
.music-hero__column {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-content: start;
}
.music-hero__row {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: span 2;
  column-gap: 12px;
  padding: 9px 0;
  border-top: 1px solid var(--border);
  font-size: 14px;
  line-height: 22px;
}
/* Every column closes with the same rule it opens with. */
.music-hero__row:last-child {
  border-bottom: 1px solid var(--border);
}
.music-hero__label {
  color: var(--text-muted);
  white-space: nowrap;
}
.music-hero__value {
  min-width: 0;
  overflow-wrap: anywhere;
}
.music-hero__value--pre {
  white-space: pre-line;
}
.music-hero__note {
  display: block;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.music-hero__youtube {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid var(--border-control);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text-brand);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
@media (hover: hover) {
  .music-hero__youtube:hover {
    background: var(--surface-raised);
  }
}
.music-hero__youtube:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
@media (max-width: 900px) {
  .music-hero {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
  .music-hero__media {
    max-width: 420px;
  }
}
@media (max-width: 640px) {
  .music-hero__media {
    max-width: none;
  }
  .music-hero__info {
    grid-template-columns: minmax(0, 1fr);
  }
  /* One column: both halves share one label width. */
  .music-hero__info {
    grid-template-columns: auto minmax(0, 1fr);
  }
  .music-hero__column {
    display: contents;
  }
  /* The next half's first row draws the rule between the two. */
  .music-hero__column:not(:last-child) > .music-hero__row:last-child {
    border-bottom: 0;
  }
}
</style>
