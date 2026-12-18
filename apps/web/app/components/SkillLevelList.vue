<script setup lang="ts">
import { gameLanguageTags } from '~/utils/locales';

/**
 * The levels of one skill: the level in effect is marked, and every level
 * says from which bloom stage it applies.
 */
defineProps<{
  current: number;
  /** Compare each level with the one before and mark the raised values. */
  compare?: boolean;
  levels: { level: number; stage: null | number; text: string }[];
}>();
const { game } = useSite();
const d = useCardDetailText();
</script>

<template>
  <ul class="skill-levels">
    <li
      v-for="(row, index) in levels"
      :key="row.level"
      class="skill-levels__row"
      :class="{ 'skill-levels__row--current': row.level === current }"
      :aria-current="row.level === current ? 'true' : undefined"
    >
      <span
        class="skill-levels__badge"
        :title="
          row.stage === null
            ? undefined
            : row.stage === 0
              ? d('skill.initial')
              : d('skill.fromBloom', { n: row.stage })
        "
        >Lv.{{ row.level }}</span
      >
      <p :lang="gameLanguageTags[game]">
        <SkillText
          :text="row.text"
          :previous="compare && index > 0 ? levels[index - 1]!.text : undefined"
        />
      </p>
    </li>
  </ul>
</template>

<style scoped>
.skill-levels {
  flex: 1;
  min-width: 0;
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.skill-levels__row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
  padding: 6px 8px;
  border-radius: 8px;
  color: var(--text-muted);
}
.skill-levels__row--current {
  background: var(--brand-subtle);
  box-shadow: inset 3px 0 0 var(--action);
  color: var(--text);
}
.skill-levels__badge {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  background: var(--surface-sunken);
  color: var(--text-muted);
}
.skill-levels__row--current .skill-levels__badge {
  background: var(--action);
  color: var(--on-action);
}
.skill-levels p {
  margin: 0;
  font-size: 13.5px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
</style>
