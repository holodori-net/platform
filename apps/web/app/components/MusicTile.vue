<script setup lang="ts">
import { ImageOff } from '@lucide/vue';

import type { MusicDisplay } from '~/composables/useMusicDisplay';

import { explainEfficiency } from '~/utils/music-eff';
import { useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags, joinNames } from '~/utils/locales';
import {
  type Difficulty,
  difficulties,
  difficultyName,
  type EfficiencyKey,
  efficiencyKeys,
  efficiencyValue,
  formatBpm,
  formatEfficiency,
  formatScoreShort,
  isNew,
  type MusicItem,
} from '~/utils/music';

/** A member as the card draws it: name, icon path and colour. */
export interface MusicTileMember {
  color?: string;
  icon: null | string;
  name: string;
}

/**
 * A song in the music list (P2Music 3, proposal D): the jacket with NEW
 * and the chorus button, then what the 顯示 panel turns on (song info,
 * score efficiency, the info table). The tile is three rows of the grid's
 * subgrid, so the difficulty cells of one row line up and the tables start
 * level. A sort by an efficiency figure adds its value under the cells.
 * The whole tile links to the song; the button and the figures sit above
 * the link.
 */
const props = defineProps<{
  display: MusicDisplay;
  members: ReadonlyMap<string, MusicTileMember>;
  /** Now, for the NEW mark. */
  now: number;
  /**
   * How soon the jacket loads: `high` for the page's largest picture,
   * `eager` for the rest of the first row; lazy otherwise.
   */
  priority?: 'eager' | 'high';
  /** The efficiency sort and its difficulty, for the value under the cells. */
  sortValue?: { difficulty: Difficulty; key: EfficiencyKey } | null;
  song: MusicItem;
}>();
const { game, path, site } = useSite();
const text = useMusicText();
const asset = useAssetUrl();

const detail = computed(() =>
  path(`/music/${encodeURIComponent(props.song.id)}`),
);
const jacket = computed(() => asset(props.song.images.jacketThumbnail));
const broken = ref(false);
watch(
  () => props.song.id,
  () => (broken.value = false),
);
const fresh = computed(() => isNew(props.song, props.now));
const player = useMusicPlayer();
const playing = computed(
  () =>
    player.musicId.value === props.song.id &&
    player.owner.value === 'chorus' &&
    player.playing.value,
);

/**
 * Up to three singers by their names in the game language; more (or none,
 * the whole roster) go by the song's singer credit.
 */
const singers = computed(() => {
  const ids = props.song.characterIds;
  const known = ids.flatMap((id) => {
    const member = props.members.get(id);
    return member ? [{ id, ...member }] : [];
  });
  const named =
    ids.length > 0 && ids.length <= 3 && known.length === ids.length;
  const names = joinNames(
    site.value,
    known.map((member) => member.name),
  );
  return {
    avatars: known.slice(0, 4),
    text: named ? names : (props.song.singer ?? names),
  };
});
const avatarStyle = (member: MusicTileMember) => {
  const url = asset(member.icon);
  return {
    background: `${member.color ?? 'var(--surface-sunken)'} ${url ? `url(${url})` : ''} center / cover no-repeat`,
  };
};
const bpm = computed(() => formatBpm(props.song.bpm));

const effLabels: Record<EfficiencyKey, Parameters<typeof text>[0]> = {
  feverShare: 'eff.feverShare',
  multiplier: 'eff.multiplier',
  score: 'eff.score',
  skillShare: 'eff.skillShare',
};
const effRows = computed(() =>
  efficiencyKeys.map((key) => ({
    cells: difficulties.map((difficulty) => {
      const value = efficiencyValue(
        props.song.difficulties[difficulty].efficiency,
        key,
      );
      return {
        difficulty,
        explanation:
          value === null
            ? null
            : explainEfficiency(props.song, difficulty, key, text),
        short:
          key === 'score' && value !== null
            ? formatScoreShort(value, site.value)
            : null,
        value: value === null ? null : formatEfficiency(key, value),
      };
    }),
    key,
    label: text(effLabels[key]),
  })),
);
/** The sorted figure of the sort's difficulty, written out in full. */
const sorted = computed(() => {
  const sort = props.sortValue;
  if (!sort) return null;
  const value = efficiencyValue(
    props.song.difficulties[sort.difficulty].efficiency,
    sort.key,
  );
  return {
    label: text(effLabels[sort.key]),
    title: `${difficultyName(sort.difficulty)} ${text(effLabels[sort.key])}`,
    value: value === null ? '—' : formatEfficiency(sort.key, value),
  };
});

const hasBody = computed(
  () => props.display.info || props.display.eff || sorted.value !== null,
);
/** Jacket, then the body and the table when shown. */
const rows = computed(
  () => 1 + (hasBody.value ? 1 : 0) + (props.display.extra ? 1 : 0),
);

const credit = (value: null | string) => value ?? '—';
const obtainText = computed(() => {
  const { obtain, unlock } = props.song;
  // The game writes "解鎖條件：…"; the row's label already says it.
  if ((obtain === 'memberQuest' || obtain === 'mainQuest') && unlock)
    return unlock.replace(/^[^：:]{1,24}[：:]\s*/u, '');
  return text(`obtain.${obtain}`);
});
const mvText = computed(() => {
  const { mv } = props.song;
  const kinds = [
    ...(mv.mv ? [text('mv.mv')] : []),
    ...(mv.live ? [text('mv.live')] : []),
    ...(mv.slides ? [text('mv.slides')] : []),
  ];
  return kinds.length ? kinds.join('・') : text('mv.none');
});
const copyright = computed(() =>
  props.song.copyright?.replace(/\s*\n\s*/g, ' ').trim(),
);
</script>

<template>
  <article
    class="music-tile"
    :class="{ 'music-tile--playing': playing }"
    :style="{ gridRow: `span ${rows}` }"
    :lang="gameLanguageTags[game]"
  >
    <div class="music-tile__jacket">
      <!-- Only the jacket and the title open the song; with the title shown,
        it is the one link keyboards and screen readers reach. -->
      <NuxtLink
        :to="detail"
        class="music-tile__cover"
        :tabindex="props.display.info ? -1 : undefined"
        :aria-hidden="props.display.info || undefined"
        :aria-label="props.display.info ? undefined : props.song.title"
        ><img
          v-if="jacket && !broken"
          v-img-error="() => (broken = true)"
          :src="jacket"
          :alt="props.song.title"
          :loading="props.priority ? 'eager' : 'lazy'"
          :fetchpriority="props.priority === 'high' ? 'high' : undefined"
          width="640"
          height="640"
        /><span v-else class="music-tile__broken"
          ><ImageOff :size="28" aria-hidden="true" /><span class="hd-sr">{{
            props.song.title
          }}</span></span
        ></NuxtLink
      >
      <span v-if="fresh" class="music-tile__new">{{ text('new') }}</span>
      <MusicChorusButton
        v-if="props.song.audio"
        :audio="props.song.audio"
        :chorus="props.song.chorus"
        :length="props.song.length"
        :music-id="props.song.id"
        :title="props.song.title"
      />
    </div>
    <div v-if="hasBody" class="music-tile__body">
      <template v-if="props.display.info">
        <NuxtLink :to="detail" class="music-tile__title">{{
          props.song.title
        }}</NuxtLink>
        <span class="music-tile__ja" lang="ja" :title="props.song.titleJa">{{
          props.song.titleJa
        }}</span>
        <span class="music-tile__singer">
          <span v-if="singers.avatars.length" class="music-tile__avatars">
            <span
              v-for="member in singers.avatars"
              :key="member.id"
              class="music-tile__avatar"
              :style="avatarStyle(member)"
              aria-hidden="true"
            />
          </span>
          <span class="music-tile__clamp"
            ><span class="hd-sr">{{ text('singer') }} </span
            >{{ singers.text }}</span
          >
        </span>
        <span class="music-tile__pills">
          <MusicCategoryPill :category="props.song.category" />
          <MusicLengthPill :seconds="props.song.length" />
          <span v-if="bpm" class="music-tile__bpm">{{ bpm }}</span>
        </span>
        <MusicDifficultyCells
          class="music-tile__cells"
          :difficulties="props.song.difficulties"
        />
      </template>
      <span v-if="sorted" class="music-tile__sorted" :title="sorted.title"
        ><span>{{ sorted.label }}</span
        ><b>{{ sorted.value }}</b></span
      >
      <span
        v-if="props.display.eff"
        class="music-tile__eff"
        role="group"
        :aria-label="text('eff.title')"
      >
        <template v-for="row in effRows" :key="row.key">
          <span class="music-tile__eff-label"
            >{{ row.label }}<span aria-hidden="true"
          /></span>
          <template v-for="cell in row.cells" :key="cell.difficulty">
            <span v-if="cell.value === null" class="music-tile__eff-value"
              >—</span
            >
            <MusicEffPopover
              v-else
              class="music-tile__eff-pop"
              :title="cell.explanation?.title ?? row.label"
              :rows="cell.explanation?.rows ?? []"
              :note="cell.explanation?.note"
              :width="row.key === 'score' ? 460 : 400"
            >
              <template #trigger
                ><span
                  class="music-tile__eff-value"
                  :aria-label="`${difficultyName(cell.difficulty)} ${row.label} ${cell.value}`"
                  ><template v-if="cell.short"
                    ><span class="music-tile__eff-full">{{ cell.value }}</span
                    ><span class="music-tile__eff-short">{{
                      cell.short
                    }}</span></template
                  ><template v-else>{{ cell.value }}</template></span
                ></template
              >
            </MusicEffPopover>
          </template>
        </template>
      </span>
    </div>
    <dl v-if="props.display.extra" class="music-tile__table">
      <dt>{{ text('credits.lyricist') }}</dt>
      <dd :title="credit(props.song.credits.lyricist)">
        {{ credit(props.song.credits.lyricist) }}
      </dd>
      <dt>{{ text('credits.composer') }}</dt>
      <dd :title="credit(props.song.credits.composer)">
        {{ credit(props.song.credits.composer) }}
      </dd>
      <dt>{{ text('credits.arranger') }}</dt>
      <dd :title="credit(props.song.credits.arranger)">
        {{ credit(props.song.credits.arranger) }}
      </dd>
      <dt>{{ text('info.obtain') }}</dt>
      <dd :title="obtainText">{{ obtainText }}</dd>
      <dt>{{ text('info.releasedAt') }}</dt>
      <dd>
        <template v-if="props.song.atLaunch || !props.song.releasedAt">{{
          text('info.atLaunch')
        }}</template>
        <SiteTime v-else :datetime="props.song.releasedAt" />
      </dd>
      <dt>{{ text('info.mv') }}</dt>
      <dd :title="mvText">{{ mvText }}</dd>
      <dt>{{ text('info.streaming') }}</dt>
      <dd>
        {{
          text(
            props.song.streamingMute ? 'streaming.muted' : 'streaming.normal',
          )
        }}
      </dd>
      <template v-if="copyright">
        <dt>{{ text('info.copyright') }}</dt>
        <dd :title="props.song.copyright ?? undefined">{{ copyright }}</dd>
      </template>
    </dl>
  </article>
</template>

<style scoped>
/* Three rows of the grid's subgrid: jacket, body, table. */
.music-tile {
  position: relative;
  display: grid;
  grid-template-rows: subgrid;
  row-gap: 10px;
  align-content: start;
  min-width: 0;
  color: var(--text);
}
.music-tile__jacket {
  position: relative;
  display: block;
  aspect-ratio: 1;
  border-radius: 14px;
  overflow: hidden;
  background: var(--surface-sunken);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow:
    0 1px 2px #0000001a,
    0 6px 18px #2a161a24;
}
.music-tile__jacket:has(.music-tile__cover:focus-visible) {
  outline: 2px solid var(--focus-ring);
  outline-offset: 4px;
}
.music-tile__cover {
  display: block;
  width: 100%;
  height: 100%;
}
.music-tile__cover:focus-visible {
  outline: none;
}
.music-tile__jacket img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.music-tile__broken {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--text-faint);
}
.music-tile__new {
  position: absolute;
  top: 10px;
  left: 10px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--action);
  color: var(--on-action);
  font-size: 11px;
  font-weight: 700;
  line-height: 16px;
}
.music-tile__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.music-tile__title,
.music-tile__ja,
.music-tile__clamp {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.music-tile__title {
  align-self: flex-start;
  max-width: 100%;
  font-size: 16px;
  font-weight: 700;
  line-height: 22px;
  color: inherit;
  text-decoration: none;
}
@media (hover: hover) {
  .music-tile__title:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}
.music-tile__title:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 4px;
}
.music-tile--playing .music-tile__title {
  color: var(--action);
}
html[data-theme$='dark'] .music-tile--playing .music-tile__title {
  color: var(--text-brand);
}
.music-tile__ja {
  margin-top: -3px;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-muted);
}
.music-tile__singer {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.music-tile__avatars {
  flex: none;
  display: inline-flex;
}
.music-tile__avatar {
  flex: none;
  display: inline-block;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  box-shadow: 0 0 0 2px var(--canvas);
}
.music-tile__avatar + .music-tile__avatar {
  margin-left: -6px;
}
.music-tile__pills {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  margin-top: 2px;
}
.music-tile__bpm {
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.music-tile__cells {
  margin-top: auto;
  padding-top: 6px;
}
.music-tile__sorted {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--pill-neutral);
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.music-tile__sorted b {
  font-size: 15px;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.music-tile__eff {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0 4px;
  margin-top: 8px;
}
.music-tile__eff-label {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0 1px;
  font-size: 10px;
  line-height: 13px;
  color: var(--text-muted);
}
.music-tile__eff-label:first-child {
  padding-top: 0;
}
.music-tile__eff-label span {
  flex: 1;
  height: 1px;
  background: var(--border);
}
.music-tile__eff-pop {
  position: relative;
  z-index: 2;
}
/* An open note rises over the tiles around it. */
.music-tile__eff-pop:focus-within {
  z-index: 30;
}
@media (hover: hover) {
  .music-tile__eff-pop:hover {
    z-index: 30;
  }
}
.music-tile__eff-value {
  display: block;
  min-width: 0;
  text-align: center;
  font-size: 11px;
  line-height: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--text);
}
@media (hover: hover) {
  .music-tile__eff-pop:hover .music-tile__eff-value {
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
}
.music-tile__eff-pop:focus-within .music-tile__eff-value {
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}
.music-tile__eff-short {
  display: none;
}
@media (max-width: 640px) {
  .music-tile__eff-full {
    display: none;
  }
  .music-tile__eff-short {
    display: inline;
  }
  .music-tile__eff-value {
    font-size: 10px;
    letter-spacing: -0.01em;
  }
}
.music-tile__table {
  align-self: start;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 1px 8px;
  margin: 0;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  font-size: 12px;
  line-height: 17px;
}
.music-tile__table dt {
  color: var(--text-muted);
}
.music-tile__table dd {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
</style>
