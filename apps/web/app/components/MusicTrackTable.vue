<script setup lang="ts">
import { ArrowDown, ArrowUp, Pause, Play } from '@lucide/vue';

import { joinNames } from '~/utils/locales';
import {
  difficulties,
  type Difficulty,
  difficultyName,
  formatLength,
  type MusicItem,
} from '~/utils/music';

/**
 * A member's songs as a track table (P2MusicDetail 9, the member page's
 * table): number, jacket (plays the chorus), title with the other singers,
 * category, length, BPM and the four difficulties. Only the column heads
 * sort it; a second click on the same head turns the order around and a
 * third goes back to the given order. On a phone each row folds into two
 * lines.
 */
const props = defineProps<{
  /** The member whose table this is: the others show as "with …". */
  highlightCharacterId?: null | string;
  /** Members by id: name, avatar URL and colour. */
  members: Record<
    string,
    { color: null | string; icon: null | string; name: string }
  >;
  /** In the order to show before any head is clicked. */
  songs: MusicItem[];
}>();
const text = useMusicText();
const { game, path, site } = useSite();
const asset = useAssetUrl();
const lang = computed(() => gameLanguageTags[game.value]);
const player = useMusicPlayer();

type SortKey = 'bpm' | 'length' | 'title' | Difficulty;
const sort = ref<null | { desc: boolean; key: SortKey }>(null);
/** The first click sorts names A–Z and numbers high to low. */
const firstDesc = (key: SortKey) => key !== 'title';
function sortBy(key: SortKey) {
  const now = sort.value;
  if (now?.key !== key) sort.value = { desc: firstDesc(key), key };
  else if (now.desc === firstDesc(key)) sort.value = { desc: !now.desc, key };
  else sort.value = null;
}
const ariaSort = (key: SortKey) =>
  sort.value?.key === key
    ? sort.value.desc
      ? 'descending'
      : 'ascending'
    : 'none';
const collator = computed(() => new Intl.Collator(lang.value));
const rows = computed(() => {
  const list = [...props.songs];
  const by = sort.value;
  if (by) {
    const value = (song: MusicItem): number | string => {
      if (by.key === 'title') return song.title;
      if (by.key === 'length') return song.length;
      if (by.key === 'bpm') return song.bpm?.main ?? 0;
      return (
        song.difficulties[by.key].level * 10_000 +
        song.difficulties[by.key].notes
      );
    };
    list.sort((a, b) => {
      const x = value(a);
      const y = value(b);
      const order =
        typeof x === 'string'
          ? collator.value.compare(x, y as string)
          : x - (y as number);
      return by.desc ? -order : order;
    });
  }
  return list.map((song) => {
    const partners = song.characterIds.filter(
      (id) => id !== props.highlightCharacterId,
    );
    return {
      bpm: song.bpm
        ? song.bpm.variable
          ? `${Math.round(song.bpm.min)}–${Math.round(song.bpm.max)}`
          : String(Math.round(song.bpm.main))
        : '—',
      jacket: asset(song.images.jacketThumbnail),
      partners: partners.length
        ? {
            avatars: partners.slice(0, 5).map((id) => ({
              color: props.members[id]?.color ?? null,
              icon: props.members[id]?.icon ?? null,
              id,
            })),
            names: joinNames(
              site.value,
              partners.map((id) => props.members[id]?.name ?? id),
            ),
          }
        : null,
      song,
    };
  });
});

// --- The jacket plays the chorus ---
const OWNER = 'chorus';
const audioOf = (song: MusicItem) => asset(song.audio);
const isMine = (song: MusicItem) =>
  player.owner.value === OWNER && player.musicId.value === song.id;
function playChorus(song: MusicItem) {
  const src = audioOf(song);
  if (!src || !song.chorus) return;
  if (isMine(song) && player.playing.value) return player.pause();
  if (isMine(song) && player.error.value) return player.retry();
  player.load(src, { musicId: song.id, owner: OWNER });
  void player.play({
    at: song.chorus.start / 1000,
    end: song.chorus.end / 1000,
  });
}
</script>

<template>
  <div class="tracks" role="table" :aria-rowcount="rows.length + 1">
    <div class="tracks__row tracks__head" role="row">
      <span class="tracks__n" role="columnheader">#</span>
      <span class="tracks__jacket-head" role="columnheader"
        ><span class="hd-sr">{{
          text('play.start', { title: '' })
        }}</span></span
      >
      <span
        class="tracks__t"
        role="columnheader"
        :aria-sort="ariaSort('title')"
      >
        <button type="button" class="tracks__sort" @click="sortBy('title')">
          {{ text('table.title')
          }}<span class="tracks__arrow" aria-hidden="true"
            ><ArrowDown
              v-if="sort?.key === 'title' && sort.desc"
              :size="13"
              :stroke-width="2.4" /><ArrowUp
              v-else-if="sort?.key === 'title'"
              :size="13"
              :stroke-width="2.4"
          /></span>
        </button>
      </span>
      <span class="tracks__cat" role="columnheader">{{
        text('table.category')
      }}</span>
      <span
        class="tracks__len"
        role="columnheader"
        :aria-sort="ariaSort('length')"
      >
        <button type="button" class="tracks__sort" @click="sortBy('length')">
          {{ text('length.label')
          }}<span class="tracks__arrow" aria-hidden="true"
            ><ArrowDown
              v-if="sort?.key === 'length' && sort.desc"
              :size="13"
              :stroke-width="2.4" /><ArrowUp
              v-else-if="sort?.key === 'length'"
              :size="13"
              :stroke-width="2.4"
          /></span>
        </button>
      </span>
      <span
        class="tracks__bpm"
        role="columnheader"
        :aria-sort="ariaSort('bpm')"
      >
        <button type="button" class="tracks__sort" @click="sortBy('bpm')">
          BPM<span class="tracks__arrow" aria-hidden="true"
            ><ArrowDown
              v-if="sort?.key === 'bpm' && sort.desc"
              :size="13"
              :stroke-width="2.4" /><ArrowUp
              v-else-if="sort?.key === 'bpm'"
              :size="13"
              :stroke-width="2.4"
          /></span>
        </button>
      </span>
      <span
        v-for="difficulty in difficulties"
        :key="difficulty"
        class="tracks__d"
        role="columnheader"
        :aria-sort="ariaSort(difficulty)"
      >
        <button type="button" class="tracks__sort" @click="sortBy(difficulty)">
          {{ difficultyName(difficulty)
          }}<span class="tracks__arrow" aria-hidden="true"
            ><ArrowDown
              v-if="sort?.key === difficulty && sort.desc"
              :size="13"
              :stroke-width="2.4" /><ArrowUp
              v-else-if="sort?.key === difficulty"
              :size="13"
              :stroke-width="2.4"
          /></span>
        </button>
      </span>
    </div>
    <div
      v-for="(row, index) in rows"
      :key="row.song.id"
      class="tracks__row tracks__item"
      role="row"
    >
      <span class="tracks__n" role="cell">{{ index + 1 }}</span>
      <span class="tracks__jacket-cell" role="cell">
        <button
          type="button"
          class="tracks__jacket"
          :class="{
            'is-on':
              isMine(row.song) &&
              (player.playing.value || player.loading.value),
          }"
          :disabled="!row.song.chorus || !row.song.audio"
          :aria-label="
            text(
              isMine(row.song) && player.playing.value
                ? 'play.pause'
                : 'play.start',
              { title: row.song.title },
            )
          "
          @click="playChorus(row.song)"
        >
          <img
            v-if="row.jacket"
            :src="row.jacket"
            alt=""
            width="52"
            height="52"
            loading="lazy"
          />
          <span class="tracks__overlay" aria-hidden="true">
            <span
              v-if="isMine(row.song) && player.loading.value"
              class="tracks__spin"
            />
            <Pause
              v-else-if="isMine(row.song) && player.playing.value"
              :size="20"
              fill="currentColor"
            />
            <Play v-else :size="20" fill="currentColor" class="tracks__play" />
          </span>
        </button>
      </span>
      <span class="tracks__t" role="cell">
        <NuxtLink
          :to="path(`/music/${row.song.id}`)"
          class="tracks__link"
          :lang="lang"
          ><b>{{ row.song.title }}</b></NuxtLink
        >
        <span v-if="row.partners" class="tracks__with" :lang="lang">
          <span class="tracks__avatars" aria-hidden="true">
            <span
              v-for="avatar in row.partners.avatars"
              :key="avatar.id"
              class="tracks__avatar"
              :style="{
                backgroundColor: avatar.color ?? undefined,
                backgroundImage: avatar.icon
                  ? `url(${avatar.icon})`
                  : undefined,
              }"
            />
          </span>
          <span class="tracks__names">{{
            text('table.with', { names: row.partners.names })
          }}</span>
        </span>
      </span>
      <span class="tracks__cat" role="cell"
        ><MusicCategoryPill :category="row.song.category"
      /></span>
      <span class="tracks__len" role="cell">{{
        formatLength(row.song.length)
      }}</span>
      <span class="tracks__bpm" role="cell">{{ row.bpm }}</span>
      <span class="tracks__cells" role="cell"
        ><MusicDifficultyCells :difficulties="row.song.difficulties"
      /></span>
    </div>
  </div>
</template>

<style scoped>
.tracks {
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  overflow: hidden;
}
.tracks__row {
  display: grid;
  grid-template-columns: 28px 52px minmax(0, 1fr) 76px 56px 64px 222px;
  gap: 10px;
  align-items: center;
  padding: 8px 14px;
}
.tracks__head {
  grid-template-columns: 28px 52px minmax(0, 1fr) 76px 56px 64px repeat(
      4,
      48px
    );
  padding: 6px 14px;
  background: var(--surface-sunken);
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}
.tracks__item {
  position: relative;
  border-top: 1px solid var(--border);
}
@media (hover: hover) {
  .tracks__item:hover {
    background: var(--surface-raised);
  }
}
.tracks__item:has(.tracks__link:focus-visible) {
  box-shadow: inset 0 0 0 2px var(--focus-ring);
}
.tracks__n {
  font-size: 13px;
  color: var(--text-muted);
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.tracks__head .tracks__n {
  font-size: 12px;
}
.tracks__head > :is(.tracks__cat, .tracks__len, .tracks__bpm, .tracks__d) {
  display: flex;
  justify-content: center;
  text-align: center;
}
.tracks__sort {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-height: 28px;
  margin: 0 -4px;
  padding: 0 4px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
[aria-sort='ascending'] > .tracks__sort,
[aria-sort='descending'] > .tracks__sort {
  color: var(--text-brand);
}
.tracks__sort:focus-visible {
  outline: 2px solid var(--focus-ring);
}
@media (hover: hover) {
  .tracks__sort:hover {
    color: var(--text);
  }
}
.tracks__arrow {
  display: inline-flex;
  width: 13px;
}
/* The difficulty columns are only 48px wide and "EXPERT" alone nearly fills
   one, so the button keeps to its label (centred over the levels) and makes
   room for the sort arrow only on the column that is sorted. */
.tracks__d .tracks__sort {
  margin: 0;
  padding: 0;
}
.tracks__d .tracks__arrow:empty {
  display: none;
}
.tracks__jacket {
  position: relative;
  z-index: 1;
  display: block;
  width: 52px;
  height: 52px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  overflow: hidden;
  background: var(--surface-sunken);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 1px 2px #0000001a;
  cursor: pointer;
}
.tracks__jacket:disabled {
  cursor: default;
}
.tracks__jacket img {
  display: block;
  width: 52px;
  height: 52px;
  object-fit: cover;
}
.tracks__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  /* fixed-colour: drawn over the song jacket, the same in every theme. */
  background: #00000059;
  color: #fff;
  opacity: 0;
  transition: opacity 0.15s;
}
.tracks__play {
  margin-left: 2px;
}
@media (hover: hover) {
  .tracks__jacket:not(:disabled):hover .tracks__overlay {
    opacity: 1;
  }
}
.tracks__jacket:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.tracks__jacket:focus-visible .tracks__overlay,
.tracks__jacket.is-on .tracks__overlay {
  opacity: 1;
}
.tracks__spin {
  width: 18px;
  height: 18px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: tracks-spin 0.8s linear infinite;
}
@keyframes tracks-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .tracks__spin {
    animation: none;
  }
  .tracks__overlay {
    transition: none;
  }
}
.tracks__item .tracks__t {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.tracks__link {
  color: inherit;
  text-decoration: none;
  min-width: 0;
}
.tracks__link b {
  display: block;
  overflow: hidden;
  font-size: 14px;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The whole row opens the song; the jacket stays its own button. */
.tracks__link::after {
  content: '';
  position: absolute;
  inset: 0;
}
.tracks__link:focus-visible {
  outline: none;
}
.tracks__with {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.tracks__avatars {
  display: inline-flex;
  flex: none;
}
.tracks__avatar {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: var(--surface-sunken) center / cover no-repeat;
  box-shadow: 0 0 0 2px var(--surface);
}
.tracks__avatar + .tracks__avatar {
  margin-left: -7px;
}
.tracks__names {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tracks__item .tracks__cat {
  justify-self: center;
}
.tracks__item .tracks__len {
  text-align: center;
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.tracks__item .tracks__bpm {
  text-align: center;
  font-size: 13px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.tracks__cells :deep(.music-cells) {
  grid-template-columns: repeat(4, 48px);
  gap: 10px;
}
.tracks__cells :deep(.music-cells__level) {
  width: 34px;
}
.tracks__cells :deep(.music-cells__notes) {
  font-size: 10px;
  line-height: 13px;
  color: var(--text-faint);
}
@media (max-width: 640px) {
  .tracks__row,
  .tracks__head {
    grid-template-columns: 20px 52px repeat(4, minmax(0, 1fr));
    row-gap: 6px;
    padding: 10px 12px;
  }
  .tracks__head {
    padding: 4px 12px;
  }
  .tracks__head > :is(.tracks__n, .tracks__t),
  .tracks__row > :is(.tracks__cat, .tracks__len, .tracks__bpm) {
    display: none;
  }
  .tracks__head > .tracks__d:nth-of-type(n) {
    grid-row: 1;
  }
  .tracks__head > .tracks__d:nth-child(7) {
    grid-column: 3;
  }
  .tracks__head > .tracks__d:nth-child(8) {
    grid-column: 4;
  }
  .tracks__head > .tracks__d:nth-child(9) {
    grid-column: 5;
  }
  .tracks__head > .tracks__d:nth-child(10) {
    grid-column: 6;
  }
  .tracks__item .tracks__t {
    grid-column: 3 / 7;
  }
  .tracks__item .tracks__cells {
    grid-column: 3 / 7;
    grid-row: 2;
  }
  .tracks__cells :deep(.music-cells) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }
  .tracks__item .tracks__jacket-cell {
    grid-row: 1 / 3;
    align-self: start;
  }
  .tracks__item .tracks__n {
    grid-row: 1 / 3;
    align-self: start;
    padding-top: 16px;
  }
}
</style>
