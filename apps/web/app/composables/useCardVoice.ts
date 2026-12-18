import type { Ref } from 'vue';

/** The music player's owner name for a card's voice line. */
const OWNER = 'card-voice';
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
 * A card's voice line (P1DetailVoiceStates), played through the site's one
 * music player so only one sound plays at a time. The file downloads on the
 * first press. The inline button always plays with sound; fullscreen plays
 * once on entering, with a mute the tab remembers. Hiding the tab pauses it
 * (no resume), and leaving the page or the card stops it.
 */
export function useCardVoice(src: Ref<null | string>) {
  const player = useMusicPlayer();
  const mine = computed(
    () =>
      src.value !== null &&
      player.src.value === src.value &&
      player.owner.value === OWNER,
  );
  const loading = computed(
    () => mine.value && player.loading.value && !player.error.value,
  );
  const playing = computed(
    () => mine.value && player.playing.value && !loading.value,
  );
  const failed = computed(() => mine.value && player.error.value);
  /** The fullscreen mute, as the tab remembers it. */
  const muted = ref(false);

  function start(withSound: boolean) {
    if (!src.value) return;
    player.load(src.value, { owner: OWNER });
    player.setMuted(!withSound);
    if (failed.value) void player.retry();
    else void player.play({ at: 0 });
  }

  /** The inline button: play, stop (and rewind) while busy, retry on failure. */
  function toggle() {
    if (mine.value && (player.playing.value || player.loading.value)) stop();
    else start(true);
  }

  function stop() {
    if (!mine.value) return;
    player.stop();
    player.setMuted(false);
  }

  /** Entering fullscreen: once, unless it already plays. */
  function enterFullscreen() {
    muted.value = recallMuted();
    if (mine.value && player.playing.value) player.setMuted(muted.value);
    else start(!muted.value);
  }

  function replay() {
    start(!muted.value);
  }

  function toggleMuted() {
    muted.value = !muted.value;
    rememberMuted(muted.value);
    if (mine.value) player.setMuted(muted.value);
  }

  function onVisibility() {
    if (document.hidden && mine.value) player.pause();
  }
  onMounted(() => {
    muted.value = recallMuted();
    document.addEventListener('visibilitychange', onVisibility);
  });
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    stop();
  });
  // Another card on the same component: the old line stops.
  watch(src, (_, before) => {
    if (before && player.src.value === before && player.owner.value === OWNER)
      stop();
  });

  return {
    enterFullscreen,
    failed,
    loading,
    muted: readonly(muted),
    playing,
    replay,
    stop,
    toggle,
    toggleMuted,
  };
}
