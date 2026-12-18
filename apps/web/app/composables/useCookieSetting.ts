/**
 * A display setting kept in a cookie for a year, so the server renders the
 * page with it at once and nothing switches after hydration. A value an
 * older version kept in localStorage under `legacyKey` is moved into the
 * cookie on the first visit; it and the `dropKeys` entries are removed.
 */
export function useCookieSetting<T>(
  name: string,
  parse: (raw: unknown) => T,
  legacy: { dropKeys?: string[]; legacyKey?: string } = {},
) {
  // No default: a visitor who never changed it gets no cookie.
  const cookie = useCookie<T | undefined>(name, {
    decode: (value) => {
      try {
        return parse(JSON.parse(decodeURIComponent(value ?? '')));
      } catch {
        return parse(null);
      }
    },
    maxAge: 60 * 60 * 24 * 365,
    path: '/',
    sameSite: 'lax',
  });
  // One copy for every caller: each `useCookie` call has a ref of its own.
  const state = useState<T>(
    `cookie-setting:${name}`,
    () => cookie.value ?? parse(null),
  );
  const moved = useState(`cookie-setting-moved:${name}`, () => false);
  if (import.meta.client && !moved.value) {
    moved.value = true;
    const stored = cookie.value !== undefined;
    onNuxtReady(() => {
      const { dropKeys = [], legacyKey } = legacy;
      const raw = legacyKey ? localStorage.getItem(legacyKey) : null;
      for (const key of [...dropKeys, legacyKey ?? []].flat())
        localStorage.removeItem(key);
      if (raw === null || stored) return;
      try {
        state.value = parse(JSON.parse(raw));
        cookie.value = state.value;
      } catch {
        // A broken entry is the same as the defaults.
      }
    });
  }
  function set(next: T) {
    state.value = next;
    cookie.value = next;
  }
  /** Back to the defaults, with the cookie removed. */
  function clear() {
    state.value = parse(null);
    cookie.value = undefined;
  }
  return { clear, set, state };
}
