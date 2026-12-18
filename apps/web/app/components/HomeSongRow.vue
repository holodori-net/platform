<script setup lang="ts">
import type { MusicTileMember } from '~/components/MusicTile.vue';

import { defaultMusicDisplay } from '~/composables/useMusicDisplay';
import { type MusicItem } from '~/utils/music';

/**
 * The home page's new songs (P2Home 7): one row of music cards that
 * scrolls sideways, with a link to the music list and the buttons that move
 * it (HomeRowMoves, P2HomeStates 1). Without songs it is the row's skeleton
 * (P2LoadingHome 2): six cards, and a bar for the note.
 */
defineProps<{
  members: ReadonlyMap<string, MusicTileMember>;
  /** "7 天內開放・2 首", or "{date} 開放・2 首" with `noteAt`. */
  note?: string;
  /** The time that stands for `{date}` in the note. */
  noteAt?: string;
  /** Now, for the NEW marks. */
  now: number;
  songs: MusicItem[] | null;
}>();
const { path } = useSite();
const h = useHomeText();
// The list's own display settings stay on the list (P2Home 7).
const display = defaultMusicDisplay();

const row = useTemplateRef<HTMLElement>('row');
</script>

<template>
  <section class="home-songs" aria-labelledby="home-songs">
    <div class="home-songs__head">
      <h2 id="home-songs">
        {{ h('songs.title')
        }}<span v-if="songs"
          ><SiteTime
            v-if="noteAt"
            date
            :datetime="noteAt"
            :text="note"
          /><template v-else>{{ note }}</template></span
        ><span v-else>&#8203;<i class="sk home-songs__sk-note" /></span>
      </h2>
      <div class="home-songs__actions">
        <NuxtLink :to="path('/music')" class="home-songs__all"
          >{{ h('songs.all') }}<LinkArrow
        /></NuxtLink>
        <HomeRowMoves :row="songs ? row : null" :items="songs" />
      </div>
    </div>
    <div ref="row" class="home-songs__row">
      <template v-if="songs">
        <MusicTile
          v-for="song in songs"
          :key="song.id"
          :song="song"
          :display="display"
          :members="members"
          :now="now"
        />
      </template>
      <template v-else>
        <MusicTileSkeleton v-for="n in 6" :key="n" :display="display" />
      </template>
    </div>
  </section>
</template>

<style scoped>
.home-songs {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.home-songs__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.home-songs__head h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.home-songs__head h2 span {
  margin-left: 10px;
  font-size: 14px;
  font-weight: 400;
  color: var(--text-muted);
}
.home-songs__head h2 .home-songs__sk-note {
  display: inline-block;
  width: 72px;
  height: 14px;
  vertical-align: -2px;
}
/* As tall as the buttons, so the head keeps its height while the row loads
   and the buttons are not there yet. */
.home-songs__actions {
  display: flex;
  align-items: center;
  min-height: 36px;
}
/* Phones put the link and buttons on their own line, so the head keeps its
   height however long the note is. */
@media (max-width: 640px) {
  .home-songs__actions {
    flex-basis: 100%;
  }
}
.home-songs__all {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
@media (hover: hover) {
  .home-songs__all:hover {
    text-decoration: underline;
  }
}
.home-songs__all:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
/* One row of cards; each card is two rows of the subgrid (jacket, info),
   so the info of every card starts level. */
.home-songs__row {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 240px;
  grid-template-rows: auto auto;
  column-gap: 20px;
  min-width: 0;
  overflow-x: auto;
  /* Sideways only: a vertical swipe over the row scrolls the page. */
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  scrollbar-width: thin;
  padding-bottom: 8px;
}
.home-songs__row > * {
  scroll-snap-align: start;
}
@media (max-width: 640px) {
  .home-songs__row {
    grid-auto-columns: 168px;
    column-gap: 12px;
  }
  .home-songs__row :deep(.music-cells__cell) {
    min-width: 22px;
  }
}
</style>
