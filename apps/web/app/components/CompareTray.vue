<script setup lang="ts">
import type { CardItem } from '~/utils/api-types';

/** The bar fixed to the bottom while at least one card is ticked for comparing. */
const props = defineProps<{
  /** The member avatar of a card, as a background style. */
  avatar?: (card: CardItem) => Record<string, string> | undefined;
  cards: readonly CardItem[];
}>();
const { path, t } = useSite();
const compare = useCompare();

const byId = computed(
  () => new Map(props.cards.map((card) => [card.id, card])),
);
const selected = computed(() =>
  compare.ids.value.flatMap((id) => {
    const card = byId.value.get(id);
    return card ? [card] : [];
  }),
);
const href = computed(() =>
  path(`/cards/compare?ids=${selected.value.map((card) => card.id).join(',')}`),
);

const undo = ref<string[] | null>(null);
let undoTimer: ReturnType<typeof setTimeout> | undefined;
function clear() {
  undo.value = [...compare.ids.value];
  compare.set([]);
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => (undo.value = null), 5000);
}
function restore() {
  if (undo.value) compare.set(undo.value);
  undo.value = null;
}
onBeforeUnmount(() => clearTimeout(undoTimer));
</script>

<template>
  <ClientOnly>
    <div
      v-if="selected.length"
      class="compare-tray"
      role="region"
      :aria-label="t('compare.tray')"
    >
      <b class="compare-tray__count">{{
        t('compare.count', { n: selected.length })
      }}</b>
      <div class="compare-tray__items">
        <span
          v-for="card in selected"
          :key="card.id"
          class="compare-tray__item"
        >
          <span
            class="avatar"
            :style="props.avatar?.(card)"
            aria-hidden="true"
          />
          <span class="compare-tray__name">{{ card.name }}</span>
        </span>
      </div>
      <button type="button" class="compare-tray__clear" @click="clear">
        {{ t('compare.clear') }}
      </button>
      <NuxtLink
        :to="href"
        class="hd-btn hd-btn--primary hd-btn--sm compare-tray__go"
      >
        {{ t('compare.go') }}<LinkArrow />
      </NuxtLink>
    </div>
    <div v-else-if="undo" class="compare-tray" role="status">
      <span>{{ t('compare.cleared') }}</span>
      <span style="flex: 1" />
      <button
        type="button"
        class="hd-btn hd-btn--secondary hd-btn--sm"
        @click="restore"
      >
        {{ t('compare.undo') }}
      </button>
    </div>
  </ClientOnly>
</template>
