<script setup lang="ts">
import type {
  MusicDifficulty,
  MusicDifficultyData,
} from '@holodori/game-data/model/music';

import { difficulties as detailDifficulties } from '~/utils/music';
import { groupShares } from '~/utils/music-detail';

/**
 * The four-difficulty table (P2MusicDetail 6): notes, NPS, gold notes,
 * scroll speed changes and the game's three note groups. The column heads
 * pick the difficulty the chart preview shows.
 */
const props = defineProps<{
  difficulties: Record<MusicDifficulty, MusicDifficultyData>;
}>();
const selected = defineModel<MusicDifficulty>('difficulty', {
  required: true,
});
const d = useMusicDetailText();
const number = new Intl.NumberFormat('en-US');

const levels = computed(
  () =>
    Object.fromEntries(
      detailDifficulties.map((key) => [key, props.difficulties[key].level]),
    ) as Record<MusicDifficulty, number>,
);
const scroll = computed(() =>
  Object.fromEntries(
    detailDifficulties.map((key) => [
      key,
      props.difficulties[key].stats?.scrollChanges ?? null,
    ]),
  ),
);
const columns = computed(() =>
  detailDifficulties.map((key) => {
    const data = props.difficulties[key];
    const stats = data.stats;
    return {
      groups: stats
        ? { ...stats.groups, shares: groupShares(stats.groups) }
        : null,
      key,
      stats,
      notes: data.notes,
    };
  }),
);
</script>

<template>
  <div class="diff-table">
    <table class="diff-table__table">
      <colgroup>
        <col class="diff-table__label-col" />
        <col v-for="difficulty in detailDifficulties" :key="difficulty" />
      </colgroup>
      <MusicDetailDiffHead
        :levels="levels"
        :scroll="scroll"
        :selected="selected"
        @select="selected = $event"
      />
      <tbody>
        <tr>
          <th scope="row">{{ d('diff.notes') }}</th>
          <td
            v-for="column in columns"
            :key="column.key"
            :class="{ sel: column.key === selected }"
          >
            <b>{{ number.format(column.notes) }}</b>
          </td>
        </tr>
        <tr>
          <th scope="row">{{ d('diff.npsAverage') }}</th>
          <td
            v-for="column in columns"
            :key="column.key"
            :class="{ sel: column.key === selected }"
          >
            <b v-if="column.stats">{{ column.stats.averageNps.toFixed(2) }}</b>
            <span v-else class="diff-table__none">—</span>
          </td>
        </tr>
        <tr>
          <th
            scope="row"
            :title="`${d('diff.npsPeak')}：${d('diff.npsPeakNote')}`"
          >
            {{ d('diff.npsPeak')
            }}<span class="diff-table__sub">{{ d('diff.npsPeakNote') }}</span>
          </th>
          <td
            v-for="column in columns"
            :key="column.key"
            :class="{ sel: column.key === selected }"
          >
            <b v-if="column.stats">{{ column.stats.peakNps }}</b>
            <span v-else class="diff-table__none">—</span>
          </td>
        </tr>
        <tr>
          <th scope="row">{{ d('diff.critical') }}</th>
          <td
            v-for="column in columns"
            :key="column.key"
            :class="{ sel: column.key === selected }"
          >
            <b v-if="column.stats">{{
              number.format(column.stats.criticalNotes)
            }}</b>
            <span v-else class="diff-table__none">—</span>
          </td>
        </tr>
        <tr>
          <th scope="row">{{ d('diff.scroll') }}</th>
          <td
            v-for="column in columns"
            :key="column.key"
            :class="{ sel: column.key === selected }"
          >
            <b v-if="column.stats?.scrollChanges">{{
              column.stats.scrollChanges
            }}</b>
            <span v-else class="diff-table__none">—</span>
          </td>
        </tr>
        <tr>
          <th
            scope="row"
            :title="`${d('diff.groups')}：${d('diff.groupsNote')}`"
          >
            {{ d('diff.groups')
            }}<span class="diff-table__sub">{{ d('diff.groupsNote') }}</span>
          </th>
          <td
            v-for="column in columns"
            :key="column.key"
            :class="{ sel: column.key === selected }"
          >
            <span v-if="column.groups" class="diff-table__groups">
              <span
                class="diff-table__bar"
                role="img"
                :aria-label="
                  d('diff.groupsLabel', {
                    flick: column.groups.flick,
                    hold: column.groups.hold,
                    tap: column.groups.tap,
                  })
                "
              >
                <span
                  v-if="column.groups.tap"
                  class="diff-table__tap"
                  :style="{ width: `${column.groups.shares.tap}%` }"
                />
                <span
                  v-if="column.groups.hold"
                  class="diff-table__hold"
                  :style="{ width: `${column.groups.shares.hold}%` }"
                />
                <span
                  v-if="column.groups.flick"
                  class="diff-table__flick"
                  :style="{ width: `${column.groups.shares.flick}%` }"
                />
              </span>
              <span class="diff-table__counts" aria-hidden="true">
                <span
                  ><i class="diff-table__tap" />{{
                    number.format(column.groups.tap)
                  }}</span
                >
                <span
                  ><i class="diff-table__hold" />{{
                    number.format(column.groups.hold)
                  }}</span
                >
                <span
                  ><i class="diff-table__flick" />{{
                    number.format(column.groups.flick)
                  }}</span
                >
              </span>
            </span>
            <span v-else class="diff-table__none">—</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.diff-table {
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  overflow: hidden;
}
.diff-table__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  color: var(--text);
}
.diff-table__label-col {
  width: 160px;
}
.diff-table :deep(.sel) {
  background: color-mix(in srgb, var(--diff-expert) 11%, var(--surface));
}
html[data-theme$='dark'] .diff-table :deep(.sel) {
  background: color-mix(in srgb, var(--diff-expert) 12%, var(--surface));
}
tbody th {
  padding: 10px 12px;
  border-top: 1px solid var(--border);
  text-align: left;
  font-weight: 500;
  color: var(--text-muted);
  white-space: nowrap;
}
td {
  padding: 10px 8px;
  border-top: 1px solid var(--border);
  text-align: center;
  font-variant-numeric: tabular-nums;
}
td b {
  font-size: 16px;
}
.diff-table__sub {
  margin-left: 6px;
  font-size: 11px;
  font-weight: 400;
}
.diff-table__none {
  color: var(--text-muted);
}
.diff-table__groups {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: stretch;
  max-width: 180px;
  margin: 0 auto;
}
.diff-table__bar {
  display: flex;
  gap: 2px;
  width: 100%;
  height: 8px;
  border-radius: 99px;
  overflow: hidden;
  background: var(--surface-sunken);
}
.diff-table__counts {
  display: flex;
  justify-content: space-between;
  gap: 2px 6px;
  font-size: 12px;
  color: var(--text-muted);
}
.diff-table__counts > span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.diff-table__counts i {
  width: 7px;
  height: 7px;
  border-radius: 2px;
}
.diff-table__tap {
  /* fixed-colour: note type colours of the chart, the same in every theme. */
  background: #5b8def;
}
.diff-table__hold {
  /* fixed-colour: note type colours of the chart, the same in every theme. */
  background: #3ecf8e;
}
.diff-table__flick {
  /* fixed-colour: note type colours of the chart, the same in every theme. */
  background: #ff5a8a;
}
@media (max-width: 640px) {
  .diff-table__table {
    table-layout: fixed;
  }
  .diff-table__label-col {
    width: 76px;
  }
  tbody th {
    padding-left: 4px;
    padding-right: 4px;
    font-size: 13px;
    white-space: normal;
  }
  td {
    padding-left: 4px;
    padding-right: 4px;
  }
  td b,
  td span {
    font-size: 13px;
  }
  .diff-table__sub {
    display: none;
  }
  .diff-table__counts {
    flex-direction: column;
    align-items: flex-start;
    padding-left: 6px;
  }
}
</style>
