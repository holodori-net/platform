import { defaultPrefs, parsePrefs, type Prefs } from '~/utils/prefs';

/**
 * The visitor's display settings, kept in the `hd_prefs` cookie for a year.
 * The server reads them to render the right theme at once; they are never
 * sent anywhere else.
 */
export function usePrefs() {
  const cookie = useCookie<Prefs>('hd_prefs', {
    decode: (value) => {
      try {
        return parsePrefs(JSON.parse(decodeURIComponent(value ?? '')));
      } catch {
        return defaultPrefs();
      }
    },
    default: defaultPrefs,
    maxAge: 60 * 60 * 24 * 365,
    path: '/',
    sameSite: 'lax',
  });
  // One copy for every caller: each `useCookie` call has a ref of its own.
  const state = useState('prefs', () => parsePrefs(cookie.value));
  const prefs = computed(() => state.value);
  function update(patch: Partial<Prefs>) {
    state.value = { ...state.value, ...patch };
    cookie.value = state.value;
  }
  return { prefs, update };
}
