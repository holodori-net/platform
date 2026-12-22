/**
 * A panel that hangs from a button of the header: a press outside, the Escape
 * key or a new page closes it, and Escape puts the focus back on the button.
 * @param root - The element around the button and its panel.
 * @param button - The button.
 * @param open - Whether the panel shows; a new one when left out.
 */
export function usePopover(
  root: Readonly<Ref<HTMLElement | null>>,
  button: Readonly<Ref<HTMLElement | null>>,
  open: Ref<boolean> = ref(false),
) {
  const route = useRoute();
  function close(refocus = false) {
    if (!open.value) return;
    open.value = false;
    if (refocus) button.value?.focus();
  }
  function outside(event: PointerEvent) {
    if (!root.value?.contains(event.target as Node)) close();
  }
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape') close(true);
  }
  function stop() {
    document.removeEventListener('pointerdown', outside);
    document.removeEventListener('keydown', escape);
  }
  watch(open, (now) => {
    if (!now) return stop();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
  });
  onBeforeUnmount(stop);
  watch(
    () => route.path,
    () => close(),
  );
  return { close, open };
}
