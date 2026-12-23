<script setup lang="ts">
import { Check, ChevronDown, Search, X } from '@lucide/vue';

import type { CardItem } from '~/utils/api-types';
import type { MessageKey } from '@holodori/og/messages';

import { attributeKeys } from '~/composables/useCardFilters';
import { gameIcons } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';
import {
  effectKeys,
  kindId,
  type SkillFact,
  type SkillFilter,
  type SkillFilterKey,
  skillMatches,
  skillSlots,
} from '~/utils/skill-facets';

/**
 * The skill filter (P1FilterSkill): a modal dialog of option chips by slot,
 * effect, condition and target, a text search, and the list of matching
 * skills, where unticking a skill excludes it. Every chip shows how many
 * cards it would match given everything else; a chip that would match none
 * is disabled.
 */
const props = defineProps<{
  /** Cards that pass every filter but this one. */
  cards: readonly CardItem[];
  /** Skill facts by card id; null while they load. */
  facts: null | Readonly<Record<string, readonly SkillFact[]>>;
  /** Every card's facts, which decide what options exist. */
  allFacts: null | Readonly<Record<string, readonly SkillFact[]>>;
  failed: boolean;
  filter: SkillFilter;
  groups: readonly { id: string; name: string }[];
  matched: number;
}>();
const emit = defineEmits<{
  open: [];
  retry: [];
  update: [patch: Partial<SkillFilter>];
}>();
const { game, t } = useSite();

const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const button = useTemplateRef<HTMLButtonElement>('button');
const open = ref(false);
function show() {
  emit('open');
  open.value = true;
  dialog.value?.showModal();
}
function close() {
  dialog.value?.close();
}
function onClose() {
  open.value = false;
  button.value?.focus();
}
/** A click on the backdrop (the dialog box itself, outside its content) closes. */
function onDialogClick(event: MouseEvent) {
  if (event.target === dialog.value) close();
}

// --- Text search: 150 ms after typing stops, never while an IME composes ---
const query = ref(props.filter.sq);
watch(
  () => props.filter.sq,
  (sq) => {
    if (sq !== query.value) query.value = sq;
  },
);
let composing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleSearch() {
  if (composing) return;
  clearTimeout(timer);
  timer = setTimeout(() => emit('update', { sq: query.value }), 150);
}
function onCompositionEnd() {
  composing = false;
  scheduleSearch();
}
onBeforeUnmount(() => clearTimeout(timer));

const selectedCount = computed(
  () =>
    props.filter.slot.length +
    props.filter.eff.length +
    props.filter.cond.length +
    props.filter.tgt.length,
);
const chipValue = computed(
  () => selectedCount.value + (props.filter.sq.trim() ? 1 : 0),
);
const active = computed(
  () => chipValue.value > 0 || props.filter.skx.length > 0,
);

/** Values of `key` some card's skill has: the options that exist. */
const present = computed(() => {
  const sets = {
    cond: new Set<string>(),
    eff: new Set<string>(),
    slot: new Set<string>(),
    tgt: new Set<string>(),
  };
  for (const list of Object.values(props.allFacts ?? {}))
    for (const fact of list) {
      sets.slot.add(fact.slot);
      for (const v of fact.effects) sets.eff.add(v);
      for (const v of fact.conditions) sets.cond.add(v);
      for (const v of fact.targets) sets.tgt.add(v);
    }
  return sets;
});

const valuesOf = (fact: SkillFact, key: SkillFilterKey): readonly string[] =>
  key === 'slot'
    ? [fact.slot]
    : key === 'eff'
      ? fact.effects
      : key === 'cond'
        ? fact.conditions
        : fact.targets;

/**
 * Cards per option of each group: those with a skill that passes the filter
 * with the group's own selection left out and has that option.
 */
const counts = computed(() => {
  const result = {} as Record<SkillFilterKey, Map<string, number>>;
  for (const key of ['slot', 'eff', 'cond', 'tgt'] as const) {
    const map = new Map<string, number>();
    for (const card of props.cards) {
      const seen = new Set<string>();
      for (const fact of props.facts?.[card.id] ?? [])
        if (skillMatches(fact, props.filter, { skip: key }))
          for (const value of valuesOf(fact, key)) seen.add(value);
      for (const value of seen) map.set(value, (map.get(value) ?? 0) + 1);
    }
    result[key] = map;
  }
  return result;
});

interface Chip {
  icon?: string;
  label: string;
  lang?: string;
  value: string;
}
interface Row {
  chips: Chip[];
  /** The row's name, in sections with more than one row. */
  label?: string;
}
const groupChips = (prefix: string) =>
  props.groups.map((group) => ({
    label: group.name,
    lang: gameLanguageTags[game.value],
    value: `${prefix}${group.id}`,
  }));
const attributeChips = (prefix: string): Chip[] =>
  Object.entries(attributeKeys).map(([type, key]) => ({
    icon: gameIcons.attribute(Number(type)) ?? undefined,
    label: t(`attr.${type}` as MessageKey),
    value: `${prefix}${key}`,
  }));

/** The chip rows of each section, with only the options that exist. */
const sections = computed(() => {
  const keep = (key: SkillFilterKey, chips: Chip[]) =>
    chips.filter(
      (chip) =>
        present.value[key].has(chip.value) ||
        props.filter[key].includes(chip.value),
    );
  return [
    {
      hint: t('skill.slotHint'),
      key: 'slot' as const,
      rows: [
        {
          chips: keep(
            'slot',
            skillSlots.map((slot) => ({
              label: t(`skill.slot.${slot}`),
              value: slot,
            })),
          ),
        },
      ],
      title: t('skill.slot'),
    },
    {
      hint: t('skill.effectHint'),
      key: 'eff' as const,
      rows: [
        {
          chips: keep(
            'eff',
            effectKeys.map((key) => ({
              label: t(`skill.eff.${key}`),
              value: key,
            })),
          ),
        },
      ],
      title: t('skill.effect'),
    },
    {
      hint: t('skill.conditionHint'),
      key: 'cond' as const,
      rows: [
        {
          chips: keep('cond', attributeChips('attr:')),
          label: t('skill.cond.attr'),
        },
        { chips: keep('cond', groupChips('grp:')), label: t('skill.cond.grp') },
        {
          chips: keep('cond', groupChips('lead:')),
          label: t('skill.cond.lead'),
        },
        {
          chips: keep('cond', [
            { label: t('skill.cond.combo'), value: 'combo' },
            { label: t('skill.cond.life'), value: 'life' },
          ]),
          label: t('skill.cond.live'),
        },
      ],
      title: t('skill.condition'),
    },
    {
      hint: t('skill.targetHint'),
      key: 'tgt' as const,
      rows: [
        {
          chips: keep('tgt', [
            { label: t('skill.tgt.all'), value: 'all' },
            { label: t('skill.tgt.self'), value: 'self' },
          ]),
          label: t('skill.tgt.scope'),
        },
        {
          chips: keep('tgt', attributeChips('attr:')),
          label: t('skill.tgt.attr'),
        },
        { chips: keep('tgt', groupChips('grp:')), label: t('skill.tgt.grp') },
      ],
      title: t('skill.target'),
    },
  ].map((section) => ({
    ...section,
    rows: (section.rows as Row[]).filter((row) => row.chips.length),
  }));
});

function toggle(key: SkillFilterKey, value: string) {
  const current = props.filter[key];
  emit('update', {
    [key]: current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value],
  });
}

/** Whether anything narrows the skills, so the matching list means something. */
const narrowed = computed(
  () => selectedCount.value > 0 || props.filter.sq.trim() !== '',
);
/** The kinds of skill that pass, highest value first, with their card counts. */
const kinds = computed(() => {
  if (!narrowed.value) return [];
  const byKind = new Map<
    string,
    { cards: Set<string>; fact: SkillFact; id: string }
  >();
  for (const card of props.cards)
    for (const fact of props.facts?.[card.id] ?? []) {
      if (!skillMatches(fact, props.filter, { kinds: false })) continue;
      const entry = byKind.get(fact.kind);
      if (entry) {
        entry.cards.add(card.id);
        if (fact.value > entry.fact.value) entry.fact = fact;
      } else
        byKind.set(fact.kind, {
          cards: new Set([card.id]),
          fact,
          id: kindId(fact.kind),
        });
    }
  return [...byKind.values()]
    .map(({ cards, fact, id }) => ({ count: cards.size, fact, id }))
    .sort(
      (a, b) =>
        b.fact.value - a.fact.value ||
        b.count - a.count ||
        (a.fact.kind < b.fact.kind ? -1 : 1),
    );
});
function toggleKind(id: string) {
  const skx = props.filter.skx;
  emit('update', {
    skx: skx.includes(id) ? skx.filter((x) => x !== id) : [...skx, id],
  });
}
function clearAll() {
  query.value = '';
  clearTimeout(timer);
  emit('update', { cond: [], eff: [], skx: [], slot: [], sq: '', tgt: [] });
}
const matchedParts = computed(() =>
  t('filter.matched', { n: '\u0000' }).split('\u0000'),
);
const titleId = useId();

// --- While the skill data loads (P1LoadingParts 2) ---
const loading = useLoading(() => open.value && !props.facts && !props.failed);
const loadFailed = computed(
  () => props.failed || (loading.view.value.timedOut && !props.facts),
);
function retry() {
  void loading.retry(() => emit('retry'));
}
/** The section titles, known before the data, over chips of these widths. */
const skeletonSections = computed(() => [
  { chips: [64, 64, 64, 88], title: t('skill.slot') },
  { chips: [96, 80, 80, 88, 72, 88, 96, 120, 88], title: t('skill.effect') },
  { chips: [88, 72, 72, 104, 96], title: t('skill.condition') },
]);
</script>

<template>
  <div class="filter-menu">
    <button
      ref="button"
      type="button"
      class="filter-chip"
      :class="{ 'filter-chip--active': active }"
      aria-haspopup="dialog"
      :aria-expanded="open"
      @click="show"
    >
      {{ t('filter.skill')
      }}<template v-if="active">
        · <b>{{ chipValue || filter.skx.length }}</b></template
      ><ChevronDown :size="15" aria-hidden="true" />
    </button>
    <dialog
      ref="dialog"
      class="skill-dialog"
      :aria-labelledby="titleId"
      @close="onClose"
      @click="onDialogClick"
    >
      <div v-if="open" class="skill-dialog__frame">
        <div class="skill-dialog__head">
          <b :id="titleId">{{ t('filter.skill') }}</b>
          <span style="flex: 1" />
          <button
            type="button"
            class="icon-button skill-dialog__close"
            :aria-label="t('filter.close')"
            @click="close"
          >
            <X :size="20" aria-hidden="true" />
          </button>
        </div>
        <label
          class="popover-search skill-dialog__search"
          :class="{ 'skill-dialog__search--waiting': !facts }"
        >
          <Search :size="16" aria-hidden="true" />
          <span class="hd-sr">{{ t('skill.search') }}</span>
          <input
            v-model="query"
            type="search"
            :placeholder="t('skill.search')"
            :disabled="!facts"
            @input="scheduleSearch"
            @compositionstart="composing = true"
            @compositionend="onCompositionEnd"
          />
        </label>
        <div class="skill-dialog__body">
          <PartError
            v-if="loadFailed"
            :title="t('skill.loadError')"
            :hint="t('skill.loadErrorHint')"
            @retry="retry"
          />
          <LoadingState
            v-else-if="!facts"
            :shown="loading.view.value.skeleton"
            :label="t('skill.loading')"
          >
            <section
              v-for="section in skeletonSections"
              :key="section.title"
              class="skill-section"
            >
              <div class="skill-section__head">
                <h3>{{ section.title }}</h3>
              </div>
              <div class="skill-chips">
                <span
                  v-for="(width, index) in section.chips"
                  :key="index"
                  class="sk skill-dialog__sk-chip"
                  :style="{ width: `${width}px` }"
                />
              </div>
            </section>
          </LoadingState>
          <template v-else>
            <section
              v-for="section in sections"
              :key="section.key"
              class="skill-section"
            >
              <div class="skill-section__head">
                <h3>{{ section.title }}</h3>
                <span>{{ section.hint }}</span>
              </div>
              <div
                v-for="(row, index) in section.rows"
                :key="index"
                :class="row.label ? 'skill-row' : 'skill-chips'"
              >
                <span v-if="row.label" class="skill-row__label">{{
                  row.label
                }}</span>
                <div :class="row.label ? 'skill-chips' : 'skill-chips__inner'">
                  <button
                    v-for="chip in row.chips"
                    :key="chip.value"
                    type="button"
                    class="skill-chip"
                    :aria-pressed="filter[section.key].includes(chip.value)"
                    :disabled="
                      !filter[section.key].includes(chip.value) &&
                      !counts[section.key].get(chip.value)
                    "
                    @click="toggle(section.key, chip.value)"
                  >
                    <Check
                      v-if="filter[section.key].includes(chip.value)"
                      :size="14"
                      :stroke-width="3"
                      aria-hidden="true"
                    />
                    <img
                      v-if="chip.icon"
                      :src="chip.icon"
                      alt=""
                      class="skill-chip__icon pic pic--disc"
                    />
                    <span :lang="chip.lang">{{ chip.label }}</span>
                    <span class="skill-chip__count">{{
                      counts[section.key].get(chip.value) ?? 0
                    }}</span>
                  </button>
                </div>
              </div>
            </section>
            <section v-if="narrowed" class="skill-matching">
              <div class="skill-matching__head">
                <h3>{{ t('skill.matching', { n: kinds.length }) }}</h3>
                <span>{{
                  t('skill.matchingHint', { n: filter.skx.length })
                }}</span>
                <span style="flex: 1" />
                <button
                  type="button"
                  class="skill-matching__all"
                  :disabled="!filter.skx.length"
                  @click="emit('update', { skx: [] })"
                >
                  {{ t('skill.tickAll') }}
                </button>
              </div>
              <ul>
                <li v-for="kind in kinds" :key="kind.id">
                  <label
                    class="skill-kind"
                    :class="{
                      'skill-kind--excluded': filter.skx.includes(kind.id),
                    }"
                  >
                    <input
                      type="checkbox"
                      class="hd-sr"
                      :checked="!filter.skx.includes(kind.id)"
                      @change="toggleKind(kind.id)"
                    />
                    <span class="skill-kind__box" aria-hidden="true"
                      ><Check
                        v-if="!filter.skx.includes(kind.id)"
                        :size="13"
                        :stroke-width="3"
                    /></span>
                    <b class="skill-kind__slot">{{
                      t(`skill.slot.${kind.fact.slot}`)
                    }}</b>
                    <span
                      class="skill-kind__text"
                      :lang="gameLanguageTags[game]"
                      ><SkillText :text="kind.fact.text"
                    /></span>
                    <span class="skill-kind__count">{{
                      t('filter.cards', { n: kind.count })
                    }}</span>
                  </label>
                </li>
              </ul>
            </section>
          </template>
        </div>
        <div class="skill-dialog__foot">
          <span aria-live="polite"
            >{{
              selectedCount
                ? t('filter.selected', { n: selectedCount })
                : t('filter.none')
            }}
            · {{ t('skill.excluded', { n: filter.skx.length }) }} ·
            {{ matchedParts[0] }}<b>{{ matched }}</b
            >{{ matchedParts[1] }}</span
          >
          <span style="flex: 1" />
          <button
            type="button"
            class="hd-btn hd-btn--secondary hd-btn--sm"
            @click="clearAll"
          >
            {{ t('filter.clear') }}
          </button>
          <button
            type="button"
            class="hd-btn hd-btn--primary hd-btn--sm"
            @click="close"
          >
            {{ t('filter.done') }}
          </button>
        </div>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.skill-dialog {
  width: min(880px, calc(100vw - 32px));
  max-width: none;
  max-height: calc(100dvh - 120px);
  margin: 96px auto auto;
  padding: 0;
  /* Only the body scrolls; the dialog itself must never scroll its head away. */
  overflow: hidden;
  border: 0;
  border-radius: 20px;
  background: var(--surface);
  color: var(--text);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow: 0 24px 64px rgb(42 22 26 / 30%);
}
.skill-dialog::backdrop {
  background: var(--scrim);
}
.skill-dialog__frame {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: calc(100dvh - 120px);
  padding: 20px 24px;
}
.skill-dialog__head {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 17px;
}
.skill-dialog__close {
  width: 36px;
  height: 36px;
}
.skill-dialog__search {
  flex: none;
}
.skill-dialog__body {
  /* Holds the visually hidden check boxes: left to the dialog, they would
     make it scrollable, and focusing one would scroll the head away. */
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-height: 0;
  overflow-y: auto;
}
.skill-dialog__search--waiting {
  opacity: 0.5;
}
.skill-dialog__sk-chip {
  height: 32px;
  border-radius: var(--radius-pill);
}
.skill-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.skill-section__head,
.skill-matching__head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
  font-size: 12px;
  color: var(--text-muted);
}
.skill-section__head h3,
.skill-matching__head h3 {
  margin: 0;
  font-size: 14px;
  color: var(--text);
}
.skill-matching__head h3 {
  font-size: 13px;
}
.skill-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.skill-row + .skill-row {
  margin-top: -2px;
}
.skill-row__label {
  flex: none;
  width: 64px;
  padding-top: 7px;
  font-size: 12px;
  color: var(--text-muted);
}
.skill-chips,
.skill-chips__inner {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.skill-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  cursor: pointer;
}
.skill-chip[aria-pressed='true'] {
  border-color: var(--action);
  background: var(--brand-subtle);
  color: var(--text-brand);
  font-weight: 700;
}
.skill-chip:disabled {
  opacity: 0.45;
  cursor: default;
}
.skill-chip:focus-visible,
.skill-kind:has(input:focus-visible) {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.skill-chip__icon {
  width: 18px;
  height: 18px;
  object-fit: contain;
}
.skill-chip__count {
  font-size: 11px;
  font-weight: 400;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.skill-chip[aria-pressed='true'] .skill-chip__count {
  color: var(--text-brand);
}
.skill-matching {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--surface-sunken);
}
.skill-matching ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.skill-matching__all {
  border: 0;
  background: transparent;
  color: var(--text-brand);
  font-size: 12px;
  cursor: pointer;
}
.skill-matching__all:disabled {
  opacity: 0.45;
  cursor: default;
}
.skill-kind {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  font-size: 13px;
  line-height: 20px;
  cursor: pointer;
}
.skill-kind__box {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: var(--action);
  color: var(--on-action);
}
.skill-kind--excluded {
  color: var(--text-muted);
}
.skill-kind--excluded .skill-kind__box {
  border: 1.5px solid var(--border-control);
  background: var(--surface);
}
.skill-kind__slot {
  flex: none;
  font-weight: 700;
  color: var(--text-muted);
}
.skill-kind__text {
  flex: 1;
  min-width: 0;
}
.skill-kind--excluded .skill-kind__text {
  text-decoration: line-through;
}
.skill-kind__count {
  flex: none;
  font-size: 12px;
  color: var(--text-muted);
}
.skill-dialog__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
  font-size: 13px;
  color: var(--text-muted);
}
.skill-dialog__foot b {
  color: var(--text);
}
/* Phones: a bottom sheet over the scrim. */
@media (max-width: 640px) {
  .skill-dialog {
    width: 100vw;
    max-height: 90dvh;
    margin: auto 0 0;
    border-radius: 20px 20px 0 0;
  }
  .skill-dialog__frame {
    max-height: 90dvh;
    padding: 16px;
  }
  .skill-row {
    flex-direction: column;
    gap: 4px;
  }
  .skill-row__label {
    width: auto;
    padding-top: 0;
  }
}
</style>
