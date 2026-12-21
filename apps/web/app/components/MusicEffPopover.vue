<script setup lang="ts">
/**
 * A figure with its calculation shown on demand (P2MusicStates 5): a mouse
 * shows it while over the figure, the keyboard while the figure has focus,
 * and a tap opens it until a tap elsewhere or Esc. The note keeps inside the
 * viewport. The rows are plain text, so the list and the song page fill it
 * from their own numbers; anything more goes in the default slot.
 */
const props = defineProps<{
  note?: string;
  rows: { label: string; strong?: 'result' | 'total'; value: string }[];
  title: string;
  /** Width of the note in px (the boards use 400, and 460 for the score). */
  width?: number;
}>();

const id = useId();
const open = ref(false);
const root = useTemplateRef<HTMLElement>('root');
const panel = useTemplateRef<HTMLElement>('panel');
const shift = ref(0);
const below = ref(true);
let pinned = false;

watch(open, async (isOpen) => {
  shift.value = 0;
  below.value = true;
  if (!isOpen) return;
  await nextTick();
  const el = panel.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const margin = 12;
  // The layout width: on a phone, innerWidth grows while the open note
  // itself widens the page.
  const width = document.documentElement.clientWidth;
  if (rect.right > width - margin) shift.value = width - margin - rect.right;
  else if (rect.left < margin) shift.value = margin - rect.left;
  if (rect.bottom > innerHeight - margin) {
    const anchor = root.value?.getBoundingClientRect();
    if (anchor && anchor.top - rect.height - 6 > margin) below.value = false;
  }
});

function onEnter(event: PointerEvent) {
  if (event.pointerType === 'mouse') open.value = true;
}
function onLeave(event: PointerEvent) {
  if (event.pointerType === 'mouse' && !pinned) open.value = false;
}
function onClick(event: MouseEvent) {
  // A mouse already opened it on hover; a click pins it. A tap toggles.
  event.preventDefault();
  event.stopPropagation();
  pinned = !pinned || !open.value;
  open.value = pinned;
}
function onFocusOut(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) {
    pinned = false;
    open.value = false;
  }
}
function onPointerDown(event: PointerEvent) {
  if (open.value && !root.value?.contains(event.target as Node)) {
    pinned = false;
    open.value = false;
  }
}
function onKey(event: KeyboardEvent) {
  if (open.value && event.key === 'Escape') {
    pinned = false;
    open.value = false;
  }
}
onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown);
  document.removeEventListener('keydown', onKey);
});
</script>

<template>
  <span
    ref="root"
    class="eff-pop"
    @pointerenter="onEnter"
    @pointerleave="onLeave"
    @focusout="onFocusOut"
  >
    <span
      class="eff-pop__trigger"
      tabindex="0"
      :aria-describedby="open ? id : undefined"
      @click="onClick"
      @focus="open = true"
      ><slot name="trigger"
    /></span>
    <span
      v-if="open"
      :id="id"
      ref="panel"
      role="tooltip"
      class="eff-pop__panel"
      :class="{ 'eff-pop__panel--above': !below }"
      :style="{
        width: `${props.width ?? 400}px`,
        transform: `translateX(calc(-50% + ${shift}px))`,
      }"
      @click.stop.prevent
    >
      <b class="eff-pop__title">{{ props.title }}</b>
      <span v-if="props.rows.length" class="eff-pop__rows">
        <span
          v-for="(row, i) in props.rows"
          :key="i"
          class="eff-pop__row"
          :class="row.strong && `eff-pop__row--${row.strong}`"
          ><span class="eff-pop__label">{{ row.label }}</span
          ><span class="eff-pop__value">{{ row.value }}</span></span
        >
      </span>
      <slot />
      <span v-if="props.note" class="eff-pop__note">{{ props.note }}</span>
    </span>
  </span>
</template>

<style scoped>
.eff-pop {
  position: relative;
  display: block;
  min-width: 0;
}
.eff-pop__trigger {
  display: block;
  min-width: 0;
  cursor: help;
  border-radius: 4px;
}
.eff-pop__trigger:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}
.eff-pop__panel {
  position: absolute;
  z-index: 40;
  top: calc(100% + 6px);
  left: 50%;
  max-width: calc(100vw - 24px);
  display: block;
  box-sizing: border-box;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  box-shadow:
    0 2px 4px #0000000f,
    0 12px 28px #2a161a24;
  color: var(--text);
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
  text-align: left;
  white-space: normal;
  cursor: auto;
}
html[data-theme$='dark'] .eff-pop__panel {
  background: var(--surface-raised);
}
.eff-pop__panel--above {
  top: auto;
  bottom: calc(100% + 6px);
}
.eff-pop__title {
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
}
.eff-pop__rows {
  display: grid;
  grid-template-columns: auto auto;
  gap: 2px 0;
}
.eff-pop__row {
  display: contents;
}
.eff-pop__label {
  color: var(--text-muted);
}
.eff-pop__value {
  padding-left: 16px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.eff-pop__row--total .eff-pop__label,
.eff-pop__row--result .eff-pop__label {
  color: var(--text);
  font-weight: 700;
}
.eff-pop__row--result .eff-pop__value {
  font-weight: 700;
}
.eff-pop__row--result > span {
  margin-top: 2px;
  padding-top: 4px;
  border-top: 1px solid var(--border);
}
.eff-pop__note {
  display: block;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 12px;
  line-height: 18px;
}
</style>
