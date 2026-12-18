<script setup lang="ts">
import { GripVertical, RotateCcw, SlidersVertical } from '@lucide/vue';

import type { MessageKey } from '@holodori/og/messages';

import { type DisplaySection, isLeveled } from '~/composables/useCardDisplay';

/**
 * The 顯示 button and panel (P1Cards): which sections card tiles show, in
 * which order. Rows reorder by dragging their handle, or with the arrow keys
 * on it. Changes apply at once.
 */
const { t } = useSite();
const cardDisplay = useCardDisplay();
const display = cardDisplay.display;

const open = ref(false);
const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const list = useTemplateRef<HTMLElement>('list');
const id = useId();
const name = (section: DisplaySection) => t(`section.${section}` as MessageKey);

function close(focus = false) {
  open.value = false;
  if (focus) button.value?.focus();
}
function onPointer(event: PointerEvent) {
  if (open.value && !root.value?.contains(event.target as Node)) close();
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && dragging.value) {
    // Esc drops the drag, not the panel.
    event.preventDefault();
    cancelDrag();
    return;
  }
  if (open.value && event.key === 'Escape') close(true);
}
onMounted(() => {
  document.addEventListener('pointerdown', onPointer);
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
  cancelDrag();
  document.removeEventListener('pointerdown', onPointer);
  document.removeEventListener('keydown', onKey);
});

// --- Reordering ---
// The dragged row follows the pointer while the rows it passes slide aside to
// open its slot; the order changes once, on release. The slot is where the
// dragged row's middle sits among the other rows' middles, so the gap opens
// right where the row is. The pointer is followed on the window, not captured
// by the handle, so a release outside the handle is never missed.
const dragging = ref<DisplaySection | null>(null);
// How far each row is moved from its place, in pixels.
const offsets = ref<Partial<Record<DisplaySection, number>>>({});
// Off while rows jump to their new places, so they don't animate there twice.
const animate = ref(true);
// The open slot the dragged row drops into, from the top of the list.
const slot = ref<null | { height: number; top: number }>(null);
let pointer: null | number = null;
let drag: null | {
  bottoms: number[];
  from: number;
  listTop: number;
  height: number;
  mids: number[];
  pitch: number;
  startY: number;
  to: number;
  tops: number[];
} = null;

function startDrag(section: DisplaySection, event: PointerEvent) {
  if (event.button !== 0 || dragging.value || !list.value) return;
  event.preventDefault();
  const rows = [...list.value.querySelectorAll('[data-section]')].map((row) =>
    row.getBoundingClientRect(),
  );
  const from = display.value.order.indexOf(section);
  const box = rows[from];
  if (!box) return;
  const next = rows[from + 1] ?? rows[from - 1];
  const gap = next
    ? Math.abs(next.top - box.top) -
      (next.top > box.top ? box.height : next.height)
    : 0;
  drag = {
    bottoms: rows.map((row) => row.bottom),
    from,
    height: box.height,
    listTop: list.value.getBoundingClientRect().top,
    mids: rows.map((row) => row.top + row.height / 2),
    pitch: box.height + gap,
    startY: event.clientY,
    to: from,
    tops: rows.map((row) => row.top),
  };
  animate.value = true;
  slot.value = { height: box.height, top: box.top - drag.listTop };
  dragging.value = section;
  pointer = event.pointerId;
  window.addEventListener('pointermove', onDrag);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', cancelDrag);
  window.addEventListener('blur', cancelDrag);
}
function onDrag(event: PointerEvent) {
  const section = dragging.value;
  if (!section || !drag || event.pointerId !== pointer) return;
  // A release the page did not see, such as outside the window.
  if (event.buttons === 0 && event.pointerType === 'mouse') {
    endDrag();
    return;
  }
  const { bottoms, from, height, listTop, mids, pitch, tops } = drag;
  // Keep the row within the list.
  const first = tops[0]!;
  const last = bottoms.at(-1)! - height;
  const top = Math.min(
    Math.max(tops[from]! + event.clientY - drag.startY, first),
    last,
  );
  const mid = top + height / 2;
  // The slot: how many of the other rows the dragged row's middle has
  // reached. A row is passed once the middles meet, so a row held at either
  // end of the list takes the end slot, even when its neighbour is taller.
  let to = 0;
  if (top >= last) to = mids.length - 1;
  else if (top > first)
    for (const [at, other] of mids.entries())
      if (at > from ? other <= mid : at < from && other < mid) to += 1;
  drag.to = to;
  slot.value = { height, top: landing(drag) - listTop };
  const next: Partial<Record<DisplaySection, number>> = {
    [section]: top - tops[from]!,
  };
  for (const [at, key] of display.value.order.entries()) {
    if (at > from && at <= to) next[key] = -pitch;
    else if (at < from && at >= to) next[key] = pitch;
  }
  offsets.value = next;
}
function stopListening() {
  pointer = null;
  window.removeEventListener('pointermove', onDrag);
  window.removeEventListener('pointerup', endDrag);
  window.removeEventListener('pointercancel', cancelDrag);
  window.removeEventListener('blur', cancelDrag);
}
async function endDrag(event?: Event) {
  if (event instanceof PointerEvent && event.pointerId !== pointer) return;
  const section = dragging.value;
  const state = drag;
  stopListening();
  drag = null;
  if (!section || !state) {
    dragging.value = null;
    offsets.value = {};
    return;
  }
  // Where the row is drawn now, measured from the slot it drops into.
  const drawn = state.tops[state.from]! + (offsets.value[section] ?? 0);
  const { from, to } = state;
  // Commit the order with every row at its new place at once, then let the
  // dropped row glide the last bit into its slot.
  animate.value = false;
  if (to !== from) cardDisplay.move(section, to);
  offsets.value = { [section]: drawn - landing(state) };
  dragging.value = null;
  slot.value = null;
  await nextTick();
  list.value?.getBoundingClientRect();
  requestAnimationFrame(() => {
    animate.value = true;
    offsets.value = {};
  });
}
function cancelDrag(event?: Event) {
  if (event instanceof PointerEvent && event.pointerId !== pointer) return;
  stopListening();
  drag = null;
  animate.value = true;
  dragging.value = null;
  slot.value = null;
  offsets.value = {};
}
/** Where the dragged row's top goes in its slot, in the viewport. */
function landing(state: NonNullable<typeof drag>) {
  const { bottoms, from, height, to, tops } = state;
  if (to > from) return bottoms[to]! - height;
  if (to < from) return tops[to]!;
  return tops[from]!;
}
function rowStyle(section: DisplaySection) {
  const y = offsets.value[section];
  if (y === undefined) return undefined;
  return { '--drag-y': `${y}px` };
}
async function moveBy(section: DisplaySection, step: -1 | 1) {
  const index = display.value.order.indexOf(section) + step;
  if (index < 0 || index >= display.value.order.length) return;
  cardDisplay.move(section, index);
  await nextTick();
  list.value
    ?.querySelector<HTMLElement>(
      `[data-section="${section}"] .display-row__handle`,
    )
    ?.focus();
}
</script>

<template>
  <div ref="root" class="filter-menu filter-menu--end">
    <button
      ref="button"
      type="button"
      class="display-button"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-controls="id"
      @click="open = !open"
    >
      <SlidersVertical :size="18" aria-hidden="true" />{{ t('display.button') }}
    </button>
    <div v-if="open" class="sheet-scrim" aria-hidden="true" @click="close()" />
    <section
      v-if="open"
      :id="id"
      role="dialog"
      :aria-label="t('display.title')"
      class="filter-popover display-panel"
    >
      <div class="display-panel__group">
        <div class="display-panel__head">
          <b>{{ t('display.heading') }}</b>
          <button
            type="button"
            class="display-panel__link"
            @click="cardDisplay.setAll(true)"
          >
            {{ t('display.allOn') }}
          </button>
          <span aria-hidden="true" class="display-panel__bar">|</span>
          <button
            type="button"
            class="display-panel__link"
            @click="cardDisplay.setAll(false)"
          >
            {{ t('display.allOff') }}
          </button>
        </div>
        <ul ref="list" class="display-panel__list">
          <li
            v-if="slot"
            class="display-slot"
            aria-hidden="true"
            :style="{ top: `${slot.top}px`, height: `${slot.height}px` }"
          />
          <li
            v-for="section in display.order"
            :key="section"
            :data-section="section"
            class="display-row"
            :class="{
              'display-row--on': display.on[section],
              'display-row--dragging': dragging === section,
              'display-row--shifted': offsets[section] !== undefined,
              'display-row--still': !animate,
            }"
            :style="rowStyle(section)"
          >
            <span
              role="button"
              tabindex="0"
              class="display-row__handle"
              :aria-label="t('display.drag', { name: name(section) })"
              aria-roledescription="sortable"
              @pointerdown="startDrag(section, $event)"
              @keydown.up.prevent="moveBy(section, -1)"
              @keydown.down.prevent="moveBy(section, 1)"
            >
              <GripVertical :size="16" aria-hidden="true" />
            </span>
            <button
              type="button"
              class="display-row__toggle"
              :aria-pressed="display.on[section]"
              @click="cardDisplay.toggle(section)"
            >
              {{ name(section) }}
            </button>
            <span v-if="isLeveled(section)" class="display-row__levels">
              <button
                v-for="level in [0, 1] as const"
                :key="level"
                type="button"
                class="display-level"
                :aria-pressed="
                  display.on[section] && display.levels[section][level]
                "
                :aria-label="
                  t('display.levelToggle', {
                    n: level + 1,
                    name: name(section),
                  })
                "
                @click="cardDisplay.toggleLevel(section, level)"
              >
                {{ t('display.level', { n: level + 1 }) }}
              </button>
            </span>
            <span
              class="display-switch"
              aria-hidden="true"
              @click="cardDisplay.toggle(section)"
            />
          </li>
        </ul>
        <p class="display-panel__hint">{{ t('display.hint') }}</p>
      </div>
      <button
        type="button"
        class="display-panel__reset"
        @click="cardDisplay.reset()"
      >
        <RotateCcw :size="15" aria-hidden="true" />{{ t('display.reset') }}
      </button>
    </section>
  </div>
</template>
