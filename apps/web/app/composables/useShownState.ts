import type { VoiceState } from '~/composables/useVoicePlayer';

/** Waits shorter than this show no loading sign (P1Loading*: 150ms). */
const SHOW_AFTER_MS = 150;

/**
 * What a sound's button draws. A wait shows its loading sign once it has
 * lasted long enough to notice; until then the button stays as it was, so a
 * file from the cache starts without a flash.
 */
export function useShownState(state: () => VoiceState) {
  const shown = ref(state());
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(state, (now) => {
    clearTimeout(timer);
    if (now === 'loading')
      timer = setTimeout(() => (shown.value = now), SHOW_AFTER_MS);
    else shown.value = now;
  });
  onScopeDispose(() => clearTimeout(timer));
  return readonly(shown);
}
