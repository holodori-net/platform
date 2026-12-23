import type { Ref } from 'vue';

/** Remembers the fullscreen mute for this tab only. */
const MUTED_KEY = 'holodori-card-voice-muted';

function recallMuted() {
  try {
    return sessionStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}
function rememberMuted(muted: boolean) {
  try {
    sessionStorage.setItem(MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Storage can be blocked; the choice then lasts while the page is open.
  }
}

/**
 * The voice line of a card's art (P1DetailVoiceStates): the inline button
 * always plays with sound; fullscreen plays once on entering, with a mute
 * the tab remembers. Leaving the card stops it.
 */
export function useCardVoice(src: Ref<null | string>) {
  const voice = useVoicePlayer();
  const state = computed(() => voice.stateOf(src.value));
  const mine = computed(
    () => src.value !== null && voice.current.value === src.value,
  );
  /** The fullscreen mute, as the tab remembers it. */
  const muted = ref(false);

  function toggle() {
    if (src.value) voice.toggle(src.value);
  }

  function stop() {
    if (mine.value) voice.stop();
  }

  /** Plays from the start with the fullscreen mute. */
  function replay() {
    if (src.value) voice.start(src.value, { muted: muted.value });
  }

  /** Entering fullscreen: once, unless it already plays. */
  function enterFullscreen() {
    muted.value = recallMuted();
    if (state.value === 'playing' || state.value === 'loading')
      voice.setMuted(muted.value);
    else replay();
  }

  function toggleMuted() {
    muted.value = !muted.value;
    rememberMuted(muted.value);
    if (mine.value) voice.setMuted(muted.value);
  }

  onMounted(() => (muted.value = recallMuted()));
  // Another card on the same component: the old line stops.
  watch(src, (_, before) => {
    if (before && voice.current.value === before) voice.stop();
  });

  return {
    enterFullscreen,
    failed: computed(() => state.value === 'failed'),
    loading: computed(() => state.value === 'loading'),
    muted: readonly(muted),
    playing: computed(() => state.value === 'playing'),
    replay,
    stop,
    toggle,
    toggleMuted,
  };
}
