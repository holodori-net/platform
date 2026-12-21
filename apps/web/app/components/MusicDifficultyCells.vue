<script setup lang="ts">
import {
  difficulties,
  difficultyChip,
  difficultyName,
  formatInteger,
  formatNps,
  type MusicItem,
} from '~/utils/music';

/**
 * The four difficulties side by side: the level on the game's colour, the
 * note count and the average notes per second under it. A difficulty whose
 * chart changes its scroll speed carries a round badge on its level.
 */
const props = defineProps<{ difficulties: MusicItem['difficulties'] }>();
const text = useMusicText();

const cells = computed(() =>
  difficulties.map((key) => {
    const data = props.difficulties[key];
    const changes = data.stats?.scrollChanges ?? 0;
    const name = difficultyName(key);
    return {
      changes,
      chip: difficultyChip(key),
      key,
      level: data.level,
      name,
      notes: formatInteger(data.notes),
      nps: data.stats ? formatNps(data.stats.averageNps) : null,
      title: changes
        ? `${name}・${text('scroll.changes', { n: changes })}`
        : name,
    };
  }),
);
</script>

<template>
  <span class="music-cells" role="group" :aria-label="text('difficulty.cells')">
    <span v-for="cell in cells" :key="cell.key" class="music-cells__cell">
      <span class="music-cells__level" :title="cell.title" :style="cell.chip"
        ><span class="hd-sr">{{ cell.name }} </span>{{ cell.level
        }}<span
          v-if="cell.changes"
          class="music-cells__scroll"
          :aria-label="text('scroll.changes', { n: cell.changes })"
          >{{ text('scroll.badge') }}</span
        ></span
      >
      <span class="music-cells__notes">{{ cell.notes }}</span>
      <span v-if="cell.nps" class="music-cells__nps">NPS {{ cell.nps }}</span>
    </span>
  </span>
</template>

<style scoped>
.music-cells {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.music-cells__cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.music-cells__level {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 20px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.music-cells__scroll {
  position: absolute;
  top: -6px;
  right: -4px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  /* fixed-colour: the speed-change badge uses the speed data colour, as in MusicChartSpeed. */
  background: #1f5fa8;
  color: #fff;
  box-shadow: 0 0 0 1.5px var(--canvas);
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  text-shadow: none;
}
html[data-theme$='dark'] .music-cells__scroll {
  /* fixed-colour: the speed-change badge uses the speed data colour, as in MusicChartSpeed. */
  background: #8cc4ff;
  color: #10233a;
}
.music-cells__notes {
  font-size: 11px;
  line-height: 14px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.music-cells__nps {
  font-size: 10px;
  line-height: 13px;
  color: var(--text-faint);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
