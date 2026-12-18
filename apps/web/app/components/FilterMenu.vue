<script setup lang="ts">
import { ChevronDown } from '@lucide/vue';

/**
 * A filter chip that opens a popover (a bottom sheet on narrow screens).
 * Options apply at once; outside clicks, Esc and "done" close it.
 */
const props = defineProps<{
  active: boolean;
  /** A note beside the title, such as how the options are grouped. */
  hint?: string;
  label: string;
  matched: number;
  /** The footer's matched sentence with `{n}`, when not counted in cards. */
  matchedText?: string;
  /** How many options are selected, for the footer. */
  selected: number;
  /** The footer's selection text, when "N selected" is not the right measure. */
  selectedLabel?: string;
  /** The footer counts members ("2 selected" in the members' measure word). */
  selectedMembers?: boolean;
  /** The 640px popover, for the member and connect-range grids. */
  wide?: boolean;
}>();
const emit = defineEmits<{ clear: [] }>();
const { t } = useSite();

const open = ref(false);
// The matched count is bold inside its sentence: split around it.
const matchedParts = computed(() =>
  (props.matchedText ?? t('filter.matched', { n: '{n}' }))
    .replace('{n}', '\u0000')
    .split('\u0000'),
);
const selectedText = computed(
  () =>
    props.selectedLabel ??
    t(props.selectedMembers ? 'filter.selectedMembers' : 'filter.selected', {
      n: props.selected,
    }),
);
const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const id = useId();

// Keep an anchored popover inside the viewport (phones get a bottom sheet).
const popover = useTemplateRef<HTMLElement>('popover');
const shift = ref(0);
watch(open, async (isOpen) => {
  shift.value = 0;
  if (!isOpen) return;
  await nextTick();
  const el = popover.value;
  if (!el || getComputedStyle(el).position === 'fixed') return;
  const rect = el.getBoundingClientRect();
  const margin = 16;
  if (rect.right > innerWidth - margin) {
    shift.value = Math.max(
      margin - rect.left,
      innerWidth - margin - rect.right,
    );
  }
});

function close(focus = false) {
  open.value = false;
  if (focus) button.value?.focus();
}
function onPointer(event: PointerEvent) {
  if (open.value && !root.value?.contains(event.target as Node)) close();
}
function onKey(event: KeyboardEvent) {
  if (open.value && event.key === 'Escape') close(true);
}
onMounted(() => {
  document.addEventListener('pointerdown', onPointer);
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointer);
  document.removeEventListener('keydown', onKey);
});
</script>

<template>
  <div ref="root" class="filter-menu">
    <button
      ref="button"
      type="button"
      class="filter-chip"
      :class="{ 'filter-chip--active': props.active }"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-controls="id"
      @click="open = !open"
    >
      <slot name="prefix" />{{ props.label
      }}<template v-if="props.active">
        · <b><slot name="value" /></b></template
      ><ChevronDown :size="15" aria-hidden="true" />
    </button>
    <!-- Phones: the popover is a bottom sheet over a scrim; a tap on the
         scrim closes it. -->
    <div v-if="open" class="sheet-scrim" aria-hidden="true" @click="close()" />
    <section
      v-if="open"
      :id="id"
      role="dialog"
      :aria-label="props.label"
      class="filter-popover"
      ref="popover"
      :class="{ 'filter-popover--wide': props.wide }"
      :style="shift ? { transform: `translateX(${shift}px)` } : undefined"
    >
      <div class="filter-popover__head">
        <b>{{ props.label }}</b>
        <span v-if="props.hint" class="filter-popover__hint">{{
          props.hint
        }}</span>
        <span style="flex: 1" />
        <slot name="actions" />
        <button type="button" class="link-button" @click="emit('clear')">
          {{ t('filter.clear') }}
        </button>
      </div>
      <slot name="top" />
      <div class="filter-popover__body"><slot /></div>
      <div class="filter-popover__foot">
        <span aria-live="polite"
          >{{ props.selected ? selectedText : t('filter.none') }} ·
          {{ matchedParts[0] }}<b>{{ props.matched }}</b
          >{{ matchedParts[1] }}</span
        >
        <span style="flex: 1" />
        <button
          type="button"
          class="hd-btn hd-btn--primary hd-btn--sm"
          @click="close(true)"
        >
          {{ t('filter.done') }}
        </button>
      </div>
    </section>
  </div>
</template>
