<script setup lang="ts">
import { ImageOff } from '@lucide/vue';

import type { CardItem, CardTileSkills } from '~/utils/api-types';
import type { MessageKey } from '@holodori/og/messages';

import { gameIcons, useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';

import {
  type DisplaySection,
  isLeveled,
  type LeveledSection,
} from '~/composables/useCardDisplay';

/**
 * A card in a list; `compare` adds the tick box of the compare list. With
 * `skills`, the tile shows the sections the 顯示 panel turns on, in its
 * order; without, only the stats.
 */
const props = defineProps<{
  card: CardItem;
  compare?: boolean;
  /**
   * How soon the art loads: `high` for the page's largest picture (fetched
   * first), `eager` for other tiles in the first screenful; lazy otherwise.
   */
  priority?: 'eager' | 'high';
  /** Heading level of the card name, so it fits the page outline. */
  nameTag?: 'h2' | 'h3';
  skills?: CardTileSkills;
}>();
const { game, path, t } = useSite();
const compareList = useCompare();
const ticked = computed(
  () => props.compare === true && compareList.has(props.card.id),
);

const asset = useAssetUrl();
/** The tile's stars, which move only while on screen. */
const starsEl = useTemplateRef<HTMLElement>('stars');
const rarityStar = useRarityStar(starsEl);
const image = computed(() => asset(props.card.images?.thumbnail));
const attribute = computed(() => gameIcons.attribute(props.card.attributeType));
const detail = computed(() =>
  path(`/cards/${encodeURIComponent(props.card.id)}`),
);
const stats = ['performance', 'technique', 'sense'] as const;
/** Pictures that failed to load, which give way to words (P1LoadingParts 6). */
const broken = reactive({ art: false, attr: false, star: false });
watch(
  () => props.card.id,
  () => Object.assign(broken, { art: false, attr: false, star: false }),
);

const cardDisplay = useCardDisplay();
const sections = computed<DisplaySection[]>(() =>
  props.skills ? cardDisplay.shown.value : ['stats'],
);
/** The levels of a leveled section that the panel shows. */
function shownLevels(section: LeveledSection) {
  const rows =
    section === 'connect'
      ? (props.skills?.connect?.levels ?? [])
      : (props.skills?.text?.[section] ?? []);
  const on = cardDisplay.display.value.levels[section];
  return rows.flatMap((row, index) =>
    on[Math.min(row.level, 2) - 1]
      ? [{ ...row, previous: index > 0 ? rows[index - 1]!.text : undefined }]
      : [],
  );
}
const sectionTitle = (section: DisplaySection) =>
  t(`section.${section}` as MessageKey);
const format = (value: number) => value.toLocaleString('en-US');
</script>

<template>
  <article
    class="card-tile"
    :class="{ 'card-tile--ticked': ticked }"
    :style="{ gridRow: `span ${3 + sections.length}` }"
  >
    <NuxtLink
      :to="detail"
      class="card-tile__art"
      tabindex="-1"
      aria-hidden="true"
    >
      <img
        v-if="image && !broken.art"
        v-img-error="() => (broken.art = true)"
        :src="image"
        alt=""
        :loading="priority ? 'eager' : 'lazy'"
        :fetchpriority="priority === 'high' ? 'high' : undefined"
        decoding="async"
        class="card-tile__image pic"
        width="640"
        height="360"
      />
      <span
        v-else-if="broken.art"
        class="card-tile__fallback"
        :lang="gameLanguageTags[game]"
        ><ImageOff :size="20" aria-hidden="true" />{{ card.name }}</span
      >
      <img
        v-if="attribute && !broken.attr"
        v-img-error="() => (broken.attr = true)"
        :src="attribute"
        :alt="t(`attr.${card.attributeType}` as MessageKey)"
        loading="lazy"
        class="card-tile__attr"
        width="32"
        height="32"
      />
      <span
        v-else
        class="attr-pill card-tile__attr-text"
        :class="`attr-pill--${card.attributeType}`"
        >{{ t(`attr.${card.attributeType}` as MessageKey) }}</span
      >
      <span
        v-if="broken.star"
        class="card-tile__stars card-tile__stars--text"
        role="img"
        :aria-label="t('rarity.stars', { n: card.rarity })"
        >{{ card.rarity }}★</span
      >
      <span
        v-else
        ref="stars"
        class="card-tile__stars"
        role="img"
        :aria-label="t('rarity.stars', { n: card.rarity })"
      >
        <img
          v-for="n in card.rarity"
          :key="n"
          v-img-error="() => (broken.star = true)"
          :src="rarityStar"
          alt=""
          loading="lazy"
        />
      </span>
    </NuxtLink>
    <div class="card-tile__head">
      <component :is="props.nameTag ?? 'h3'" class="card-tile__title">
        <NuxtLink
          :to="detail"
          class="card-tile__name"
          :lang="gameLanguageTags[game]"
          >{{ card.name }}</NuxtLink
        >
      </component>
      <label v-if="props.compare" class="card-tile__compare">
        <input
          type="checkbox"
          :checked="ticked"
          @change="compareList.toggle(card.id)"
        />{{ t('compare.tick') }}
      </label>
    </div>
    <span class="card-tile__member" :lang="gameLanguageTags[game]">{{
      card.characterName
    }}</span>
    <template v-for="section in sections" :key="section">
      <div v-if="section === 'stats'" class="card-tile__stats">
        <template v-for="(stat, index) in stats" :key="stat">
          <span v-if="index > 0" class="card-tile__op" aria-hidden="true"
            >+</span
          >
          <span
            class="card-tile__stat"
            :class="{
              'card-tile__stat--top': card.specializations.includes(stat),
            }"
          >
            <span class="hd-sr">{{ t(`stat.${stat}`) }}</span>
            <StatIcon :stat="stat" />
            {{ format(card.stats[stat]) }}
          </span>
        </template>
        <span class="card-tile__op" aria-hidden="true">=</span>
        <span class="hd-sr">{{ t('stat.total') }}</span>
        <b class="card-tile__total">{{ format(card.total) }}</b>
      </div>
      <section v-else-if="isLeveled(section)" class="card-tile__section">
        <template v-if="shownLevels(section).length">
          <div class="card-tile__section-head">
            <h3>{{ sectionTitle(section) }}</h3>
            <span class="card-tile__rule" aria-hidden="true" />
          </div>
          <div
            :class="{
              'card-tile__connect': section === 'connect',
            }"
          >
            <ConnectGrid
              v-if="section === 'connect' && skills?.connect?.positions.length"
              class="card-tile__connect-grid"
              :positions="skills.connect.positions"
              :label="sectionTitle('connect')"
            />
            <div class="card-tile__levels">
              <div
                v-for="row in shownLevels(section)"
                :key="row.level"
                class="card-tile__level"
              >
                <span>{{ t('display.level', { n: row.level }) }}</span>
                <p :lang="gameLanguageTags[game]">
                  <SkillText :text="row.text" :previous="row.previous" />
                </p>
              </div>
            </div>
          </div>
        </template>
      </section>
      <section v-else class="card-tile__section">
        <template v-if="skills?.text?.leader">
          <div class="card-tile__section-head">
            <h3>{{ sectionTitle(section) }}</h3>
            <span
              v-if="skills.costumeName"
              class="card-tile__costume"
              :lang="gameLanguageTags[game]"
              >{{ skills.costumeName }}</span
            >
            <span class="card-tile__rule" aria-hidden="true" />
          </div>
          <p :lang="gameLanguageTags[game]">
            <SkillText :text="skills.text.leader" />
          </p>
        </template>
      </section>
    </template>
  </article>
</template>
