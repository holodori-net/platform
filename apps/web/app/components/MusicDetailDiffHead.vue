<script setup lang="ts">
import type { MusicDifficulty } from '@holodori/game-data/model/music';

import { difficulties as detailDifficulties } from '~/utils/music';

/**
 * The difficulty columns' heads of the detail tables (P2MusicDetail 6, 10):
 * a 4px difficulty-colour top edge, the name pill, the level; a column with
 * scroll speed changes gets the blue badge. Each head picks the difficulty
 * the page shows.
 */
defineProps<{
  levels: Record<MusicDifficulty, number>;
  /** Scroll speed changes per difficulty (0 or null: no badge). */
  scroll?: Partial<Record<MusicDifficulty, null | number>>;
  selected: MusicDifficulty;
}>();
const emit = defineEmits<{ select: [MusicDifficulty] }>();
const d = useMusicDetailText();
const text = useMusicText();
const name = (difficulty: MusicDifficulty) => difficulty.toUpperCase();
</script>

<template>
  <thead>
    <tr>
      <th scope="col" class="diff-head__corner">{{ d('diff.head') }}</th>
      <th
        v-for="difficulty in detailDifficulties"
        :key="difficulty"
        scope="col"
        class="diff-head__col"
        :class="{ sel: difficulty === selected }"
        :style="{
          '--diff': `var(--diff-${difficulty})`,
          '--diff-tint': `var(--diff-${difficulty}-tint)`,
          '--diff-ink': `var(--diff-${difficulty}-ink)`,
          '--diff-line': `var(--diff-${difficulty}-line)`,
        }"
      >
        <button
          type="button"
          class="diff-head__btn"
          :aria-pressed="difficulty === selected"
          @click="emit('select', difficulty)"
        >
          <span class="diff-head__pill"
            >{{ name(difficulty)
            }}<span
              v-if="scroll?.[difficulty]"
              class="diff-head__scroll"
              :title="`${name(difficulty)}・${text('scroll.changes', { n: scroll[difficulty]! })}`"
              >{{ text('scroll.badge') }}</span
            ></span
          >
          <b class="diff-head__level">{{ levels[difficulty] }}</b>
          <span v-if="difficulty === selected" class="hd-sr">{{
            d('diff.previewing')
          }}</span>
        </button>
      </th>
    </tr>
  </thead>
</template>

<style scoped>
.diff-head__corner {
  padding: 12px;
  text-align: left;
  vertical-align: top;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
}
.diff-head__col {
  padding: 0;
  vertical-align: top;
  border-top: 4px solid var(--diff);
}
.diff-head__btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 100%;
  padding: 12px 6px 10px;
  border: 0;
  background: transparent;
  color: var(--text);
  cursor: pointer;
}
.diff-head__btn:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}
@media (hover: hover) {
  .diff-head__col:not(.sel) .diff-head__btn:hover {
    background: color-mix(in srgb, var(--diff) 8%, transparent);
  }
}
.diff-head__pill {
  position: relative;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--diff-tint);
  box-shadow: inset 0 0 0 1px var(--diff-line);
  color: var(--diff-ink);
  font-size: 12px;
  font-weight: 700;
  line-height: 20px;
  letter-spacing: 0.06em;
}
.diff-head__scroll {
  position: absolute;
  top: -6px;
  right: -8px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  /* fixed-colour: the speed-change badge uses the speed data colour, as in MusicChartSpeed. */
  background: #1f5fa8;
  box-shadow: 0 0 0 1.5px var(--canvas);
  color: #fff;
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0;
  text-shadow: none;
}
html[data-theme$='dark'] .diff-head__scroll {
  /* fixed-colour: the speed-change badge uses the speed data colour, as in MusicChartSpeed. */
  background: #8cc4ff;
  color: #10233a;
}
.diff-head__level {
  font-size: 32px;
  line-height: 36px;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 640px) {
  .diff-head__corner,
  .diff-head__col {
    padding-left: 4px;
    padding-right: 4px;
  }
  .diff-head__pill {
    padding: 0 6px;
    font-size: 10px;
  }
  .diff-head__level {
    font-size: 26px;
    line-height: 30px;
  }
}
</style>
