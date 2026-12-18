const storageKey = 'hd_compare';

/**
 * The compare list: card ids in the order they were ticked. It lives in
 * sessionStorage, so it survives navigation and reloads in this tab only.
 */
export function useCompare() {
  const ids = useState<string[]>('compare-ids', () => []);
  const loaded = useState('compare-loaded', () => false);

  // Read after hydration, so the server-rendered page (no list) matches.
  if (import.meta.client && !loaded.value) {
    loaded.value = true;
    onNuxtReady(() => {
      try {
        const stored: unknown = JSON.parse(
          sessionStorage.getItem(storageKey) ?? '[]',
        );
        if (Array.isArray(stored))
          ids.value = stored.filter((id) => typeof id === 'string');
      } catch {
        // A broken entry is the same as an empty list.
      }
    });
  }

  function set(next: string[]) {
    ids.value = next;
    if (import.meta.client)
      sessionStorage.setItem(storageKey, JSON.stringify(next));
  }
  return {
    has: (id: string) => ids.value.includes(id),
    ids: readonly(ids),
    set,
    toggle: (id: string) =>
      set(
        ids.value.includes(id)
          ? ids.value.filter((item) => item !== id)
          : [...ids.value, id],
      ),
  };
}
