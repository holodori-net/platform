<script setup lang="ts">
import type {
  CardDetail,
  Potential,
  SkillEffectTypes,
} from '@holodori/og/card-detail';

import { skillUnlockStage } from '@holodori/og/card-detail';

/**
 * The special, active and passive skills of a card, level by level, each
 * under the icon the game shows for it: the skill kind's tile, the mark of
 * what the skill does at its current level, and the kind's letters.
 */
const props = defineProps<{
  /** What every level of each skill does; null leaves the marks out. */
  effectTypes: null | SkillEffectTypes;
  /** Stored paths of the skill tiles and labels; absent in data built before them. */
  artwork?: CardDetail['artwork'];
  /** Stored paths of the effect marks; absent in data built before them. */
  icons?: CardDetail['skillIcons'];
  /** The level of each skill at the chosen bloom stage. */
  levels: Record<'active' | 'passive' | 'special', number>;
  potentials: Potential[];
  skillText: CardDetail['skillText'];
}>();
const d = useCardDetailText();
const asset = useAssetUrl();
const effectIcon = (
  kind: 'activeSkill' | 'passiveSkill' | 'specialSkill',
  effectType: null | number,
) =>
  effectType === null
    ? null
    : asset(
        props.icons?.[kind === 'passiveSkill' ? 'passive' : 'active'][
          effectType
        ],
      );
const tiles = {
  activeSkill: ['skillActiveBase', 'skillActiveLabel'],
  passiveSkill: ['skillPassiveBase', 'skillPassiveLabel'],
  specialSkill: ['skillSpecialBase', 'skillSpecialLabel'],
} as const;
const sections = computed(() =>
  (
    [
      { icon: 'specialSkill', key: 'special', title: d('skill.special') },
      { icon: 'activeSkill', key: 'active', title: d('skill.active') },
      { icon: 'passiveSkill', key: 'passive', title: d('skill.passive') },
    ] as const
  )
    .map((section) => ({
      ...section,
      base: asset(props.artwork?.[tiles[section.icon][0]]) ?? undefined,
      effect: effectIcon(
        section.icon,
        props.effectTypes?.[section.key][props.levels[section.key]] ?? null,
      ),
      label: asset(props.artwork?.[tiles[section.icon][1]]) ?? undefined,
      rows: props.skillText[section.key]
        .filter((row) => row.text)
        .map((row) => ({
          ...row,
          stage: skillUnlockStage(props.potentials, section.key, row.level),
        })),
    }))
    .filter((section) => section.rows.length),
);
</script>

<template>
  <section
    v-if="sections.length"
    class="card-skills"
    :aria-label="d('skills.title')"
  >
    <div class="card-skills__legend">
      <span><i aria-hidden="true" />{{ d('skill.legendActive') }}</span>
      <span
        ><b>{{ d('skill.legendRed') }}</b> {{ d('skill.legendRaised') }}</span
      >
    </div>
    <section
      v-for="section in sections"
      :key="section.key"
      class="card-skills__skill"
    >
      <span
        class="card-skills__icon pic-group"
        :class="`card-skills__icon--${section.key}`"
        aria-hidden="true"
      >
        <img
          v-if="section.base"
          :src="section.base"
          alt=""
          loading="lazy"
          decoding="async"
        />
        <img
          v-if="section.effect"
          :key="section.effect"
          :src="section.effect"
          alt=""
          class="card-skills__effect"
          loading="lazy"
          decoding="async"
        />
        <img
          v-if="section.label"
          :src="section.label"
          alt=""
          class="card-skills__label"
          loading="lazy"
          decoding="async"
        />
      </span>
      <div>
        <h2>
          {{ section.title
          }}<span>{{ d('skill.current', { n: levels[section.key] }) }}</span>
        </h2>
        <SkillLevelList
          :levels="section.rows"
          :current="levels[section.key]"
          compare
        />
      </div>
    </section>
  </section>
</template>

<style scoped>
.card-skills {
  padding: 4px 16px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}
.card-skills__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  padding: 10px 0 8px;
  font-size: 12px;
  color: var(--text-muted);
}
.card-skills__legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.card-skills__legend i {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  background: var(--brand-subtle);
  box-shadow: inset 3px 0 0 var(--action);
}
.card-skills__legend b {
  color: var(--text-brand);
}
.card-skills__skill {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 4px 14px;
  padding: 12px 0;
  border-top: 1px solid color-mix(in srgb, var(--border) 60%, var(--surface));
}
.card-skills__skill:last-child {
  padding-bottom: 10px;
}
.card-skills__skill > div {
  min-width: 0;
}
.card-skills__icon {
  position: relative;
  width: 72px;
  height: 72px;
  border-radius: 16px;
  /* The marks are white and reach past the tile; a thin shade keeps their
     edges on a light surface. */
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  filter: drop-shadow(0 0 1px rgb(36 35 76 / 55%));
}
.card-skills__icon img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.card-skills__icon .card-skills__effect {
  padding: 4px;
}
/* The kind's letters sit on the tile's lower left, as in the game. */
.card-skills__icon .card-skills__label {
  inset: auto auto 4px -2.4px;
  width: auto;
  height: 43%;
  aspect-ratio: 70 / 53;
}
.card-skills__icon--active .card-skills__label {
  aspect-ratio: 50 / 52;
}
.card-skills__icon--passive .card-skills__label {
  aspect-ratio: 45 / 52;
}
@media (max-width: 640px) {
  .card-skills__skill {
    grid-template-columns: 64px minmax(0, 1fr);
    gap: 4px 12px;
  }
  .card-skills__icon {
    width: 64px;
    height: 64px;
  }
}
.card-skills h2 {
  margin: 0 0 4px;
  font-size: 15px;
  line-height: 22px;
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  align-items: baseline;
}
.card-skills h2 span {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-muted);
}
</style>
