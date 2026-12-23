<script setup lang="ts">
import type { MemberVoicesPayload } from '@holodori/game-data/model/member-pages';
import { memberVoiceCategories } from '@holodori/game-data/model/member-pages';
import { Volume2 } from '@lucide/vue';

import type { Projected } from '~/utils/api-types';

import { gameLanguageTags } from '~/utils/locales';

/**
 * What the member says in the game (P8MemberVoice 2): the lines of one
 * category at a time, in two columns filled left first. A line goes on
 * playing while another category shows; its tab carries a mark.
 */
const props = defineProps<{
  /** The member's cards that have lines of their own. */
  cards: { id: string; name: string }[];
  japanese: boolean;
  lines: Projected<MemberVoicesPayload>['voices'];
}>();
defineSlots<{ switch: () => unknown }>();
const { game, path } = useSite();
const m = useMemberText();
const lang = computed(() => gameLanguageTags[game.value]);
const asset = useAssetUrl();
const voice = useVoicePlayer();

const tabs = computed(() =>
  memberVoiceCategories
    .map((id) => {
      const lines = props.lines
        .filter((line) => line.category === id)
        .flatMap((line) => {
          const src = asset(line.audio);
          return src ? [{ ...line, foldable: id === 'other', src }] : [];
        });
      const half = Math.ceil(lines.length / 2);
      return {
        columns: [lines.slice(0, half), lines.slice(half)].filter(
          (column) => column.length,
        ),
        count: lines.length,
        id,
        name: m(`voices.category.${id}`),
        playing: lines.some((line) => voice.stateOf(line.src) === 'playing'),
      };
    })
    .filter((tab) => tab.count),
);
const total = computed(() =>
  tabs.value.reduce((sum, tab) => sum + tab.count, 0),
);
const chosen = ref<string>(memberVoiceCategories[0]);
const current = computed(
  () => tabs.value.find((tab) => tab.id === chosen.value) ?? tabs.value[0],
);
const time = computed(() => ({
  current: voice.currentTime.value,
  duration: voice.duration.value,
}));

/** Arrow keys, Home and End move along the tabs, as one tab stop. */
const list = ref<HTMLElement>();
function onKey(event: KeyboardEvent) {
  const now = tabs.value.findIndex((tab) => tab.id === current.value?.id);
  const count = tabs.value.length;
  const to = {
    ArrowLeft: (now - 1 + count) % count,
    ArrowRight: (now + 1) % count,
    End: count - 1,
    Home: 0,
  }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  chosen.value = tabs.value[to]!.id;
  (list.value?.children[to] as HTMLElement | undefined)?.focus();
}
</script>

<template>
  <section
    v-if="current"
    class="member-voices"
    :aria-label="m('voices.title', { n: total })"
  >
    <div class="member-voices__head">
      <h2>{{ m('voices.title', { n: total }) }}</h2>
      <slot name="switch" />
    </div>
    <div
      ref="list"
      class="member-voices__tabs"
      role="tablist"
      :aria-label="m('voices.categories')"
      @keydown="onKey"
    >
      <button
        v-for="tab in tabs"
        :id="`voices-tab-${tab.id}`"
        :key="tab.id"
        type="button"
        role="tab"
        :aria-selected="tab.id === current.id"
        :tabindex="tab.id === current.id ? 0 : -1"
        aria-controls="voices-panel"
        @click="chosen = tab.id"
      >
        {{ tab.name }} <i>{{ tab.count }}</i>
        <Volume2
          v-if="tab.playing"
          :size="16"
          role="img"
          :aria-label="m('voices.playing')"
        />
      </button>
    </div>
    <div
      id="voices-panel"
      class="member-voices__panel"
      :class="{ 'member-voices__panel--one': current.columns.length < 2 }"
      role="tabpanel"
      :aria-labelledby="`voices-tab-${current.id}`"
    >
      <ul v-for="(column, n) in current.columns" :key="`${current.id}-${n}`">
        <VoiceLineRow
          v-for="line in column"
          :key="line.id"
          :japanese="japanese"
          :line="line"
          :state="voice.stateOf(line.src)"
          :time="time"
          @toggle="voice.toggle(line.src)"
        />
      </ul>
    </div>
    <p v-if="cards.length" class="member-voices__cards">
      {{ m('voices.cards')
      }}<template v-for="(card, n) in cards" :key="card.id"
        ><template v-if="n">{{ m('voices.separator') }}</template
        ><NuxtLink :to="path(`/cards/${card.id}`)" :lang="lang">{{
          card.name
        }}</NuxtLink></template
      >
    </p>
  </section>
</template>

<style scoped>
.member-voices {
  --voice-name: 112px;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.member-voices__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
}
.member-voices h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.member-voices__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.member-voices__tabs button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
}
.member-voices__tabs i {
  font-style: normal;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.member-voices__tabs svg {
  color: var(--text-brand);
}
@media (hover: hover) {
  .member-voices__tabs button:hover {
    border-color: var(--text-brand);
    background: var(--surface-raised);
  }
}
.member-voices__tabs button[aria-selected='true'] {
  border-color: var(--action);
  background: var(--brand-subtle);
  color: var(--text-brand);
  font-weight: 700;
}
.member-voices__tabs button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.member-voices__panel {
  --line: color-mix(in srgb, var(--border) 60%, var(--surface));
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  overflow: hidden;
}
.member-voices__panel--one {
  grid-template-columns: minmax(0, 1fr);
}
.member-voices ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
.member-voices ul + ul {
  border-left: 1px solid var(--line);
}
.member-voices__cards {
  margin: 0;
  font-size: 13px;
  line-height: 24px;
  color: var(--text-muted);
}
@container (max-width: 760px) {
  .member-voices__tabs {
    gap: 6px;
  }
  .member-voices__tabs button {
    flex: 1 1 auto;
    gap: 4px;
    padding: 0 8px;
  }
  .member-voices__panel {
    grid-template-columns: minmax(0, 1fr);
  }
  .member-voices ul + ul {
    border-top: 1px solid var(--line);
    border-left: 0;
  }
}
</style>
