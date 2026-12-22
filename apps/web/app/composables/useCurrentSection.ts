/**
 * The section being read, for a page's table of contents: the last one whose
 * top has passed the upper part of the window, or the last one of all at the
 * end of the page. A section chosen in the contents stays marked until the
 * reader scrolls on: after the jump a short one leaves the next one's top in
 * the upper part too, and one near the end cannot reach the top at all.
 * @param ids - The ids of the page's sections, in order.
 */
export function useCurrentSection(ids: () => string[]) {
  const current = ref(ids()[0]!);
  let chosen = false;
  function mark() {
    if (chosen) return;
    const line = window.innerHeight * 0.3;
    let found = ids()[0]!;
    for (const id of ids()) {
      const top = document.getElementById(id)?.getBoundingClientRect().top;
      if (top !== undefined && top <= line) found = id;
    }
    const atEnd =
      window.innerHeight + window.scrollY >=
      document.documentElement.scrollHeight - 2;
    current.value = atEnd ? ids().at(-1)! : found;
  }
  function choose(event: MouseEvent) {
    const link = (event.target as Element | null)?.closest?.('a[href^="#"]');
    const id = link?.getAttribute('href')?.slice(1);
    if (!id || !ids().includes(id)) return;
    chosen = true;
    current.value = id;
  }
  /** The reader scrolls: by wheel, touch, keys or the scroll bar. */
  function release() {
    chosen = false;
  }
  const releasing = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
  onMounted(() => {
    mark();
    window.addEventListener('scroll', mark, { passive: true });
    window.addEventListener('resize', mark, { passive: true });
    document.addEventListener('click', choose);
    for (const type of releasing)
      window.addEventListener(type, release, { passive: true });
  });
  onBeforeUnmount(() => {
    window.removeEventListener('scroll', mark);
    window.removeEventListener('resize', mark);
    document.removeEventListener('click', choose);
    for (const type of releasing) window.removeEventListener(type, release);
  });
  return current;
}
