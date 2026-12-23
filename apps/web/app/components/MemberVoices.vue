<script setup lang="ts">
import type { MemberVoicesPayload } from '@holodori/game-data/model/member-pages';
import { memberVoiceCategories } from '@holodori/game-data/model/member-pages';
import { Volume2 } from '@lucide/vue';

import type { Projected } from '~/utils/api-types';

import { gameLanguageTags } from '~/utils/locales';

/**
 * What the member says in the game (P8MemberVoice 2): every line under its
 * category, in two columns filled left first. A category's button shows only
 * its lines until it is pressed again; the choice is kept in the address. A
 * line goes on playing while it is hidden, and its button carries a mark.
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
const route = useRoute();
const router = useRouter();
const voice = useVoicePlayer();

const categories = computed(() =>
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
    .filter((category) => category.count),
);
const total = computed(() =>
  categories.value.reduce((sum, { count }) => sum + count, 0),
);
const chosen = computed(() =>
  categories.value.find(({ id }) => id === route.query.voice),
);
const shown = computed(() =>
  chosen.value ? [chosen.value] : categories.value,
);
function toggle(id: string) {
  const { voice: now, ...query } = route.query;
  void router.replace({
    query: now === id ? query : { ...query, voice: id },
  });
}
const time = computed(() => ({
  current: voice.currentTime.value,
  duration: voice.duration.value,
}));
</script>

<template>
  <section
    v-if="total"
    class="member-voices"
    :aria-label="m('voices.title', { n: total })"
  >
    <div class="member-voices__head">
      <h2>{{ m('voices.title', { n: total }) }}</h2>
      <slot name="switch" />
    </div>
    <div
      class="member-voices__categories"
      role="group"
      :aria-label="m('voices.categories')"
    >
      <button
        v-for="category in categories"
        :key="category.id"
        type="button"
        :aria-pressed="category.id === chosen?.id"
        @click="toggle(category.id)"
      >
        {{ category.name }} <i>{{ category.count }}</i>
        <Volume2
          v-if="category.playing"
          :size="16"
          role="img"
          :aria-label="m('voices.playing')"
        />
      </button>
    </div>
    <div class="member-voices__panel">
      <template v-for="category in shown" :key="category.id">
        <h3>{{ category.name }}</h3>
        <div
          class="member-voices__lines"
          :class="{ 'member-voices__lines--one': category.columns.length < 2 }"
        >
          <ul v-for="(column, n) in category.columns" :key="n">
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
      </template>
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
.member-voices__categories {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.member-voices__categories button {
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
.member-voices__categories i {
  font-style: normal;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.member-voices__categories svg {
  color: var(--text-brand);
}
@media (hover: hover) {
  .member-voices__categories button:hover {
    border-color: var(--text-brand);
    background: var(--surface-raised);
  }
}
.member-voices__categories button[aria-pressed='true'] {
  border-color: var(--action);
  background: var(--brand-subtle);
  color: var(--text-brand);
  font-weight: 700;
}
.member-voices__categories button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.member-voices__panel {
  --line: color-mix(in srgb, var(--border) 60%, var(--surface));
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  overflow: hidden;
}
.member-voices h3 {
  margin: 0;
  padding: 8px 16px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-raised);
  font-size: 14px;
  line-height: 24px;
}
.member-voices__lines + h3 {
  border-top: 1px solid var(--border);
}
.member-voices__lines {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.member-voices__lines--one {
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
  .member-voices__categories {
    gap: 6px;
  }
  .member-voices__categories button {
    flex: 1 1 auto;
    gap: 4px;
    padding: 0 8px;
  }
  .member-voices__lines {
    grid-template-columns: minmax(0, 1fr);
  }
  .member-voices ul + ul {
    border-top: 1px solid var(--line);
    border-left: 0;
  }
}
</style>
