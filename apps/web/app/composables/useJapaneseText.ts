const STORED = 'holodori-voice-japanese';

/**
 * The switch that adds the Japanese original below spoken lines. The choice
 * is kept for every page and starts off; a game language that is Japanese
 * already has no switch.
 */
export function useJapaneseText() {
  const { game } = useSite();
  /** Whether there is an original to show besides the text. */
  const translated = computed(() => game.value !== 'jpn');
  const wanted = ref(false);
  onMounted(() => {
    try {
      wanted.value = localStorage.getItem(STORED) === '1';
    } catch {
      // Storage can be blocked; the texts then start without the Japanese.
    }
  });
  const on = computed({
    get: () => wanted.value,
    set(value) {
      wanted.value = value;
      try {
        localStorage.setItem(STORED, value ? '1' : '0');
      } catch {
        // Storage can be blocked; the choice then lasts for this page only.
      }
    },
  });
  return {
    on,
    shown: computed(() => translated.value && on.value),
    translated,
  };
}
