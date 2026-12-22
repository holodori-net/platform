/**
 * The section being read, for a page's table of contents: the last one whose
 * top has passed the upper part of the window, or the last one of all at the
 * end of the page.
 * @param ids - The ids of the page's sections, in order.
 */
export function useCurrentSection(ids: () => string[]) {
  const current = ref(ids()[0]!);
  function mark() {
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
  onMounted(() => {
    mark();
    window.addEventListener('scroll', mark, { passive: true });
    window.addEventListener('resize', mark, { passive: true });
  });
  onBeforeUnmount(() => {
    window.removeEventListener('scroll', mark);
    window.removeEventListener('resize', mark);
  });
  return current;
}
