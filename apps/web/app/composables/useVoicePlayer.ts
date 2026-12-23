/** The music player's owner name for a spoken line, wherever it is played. */
const OWNER = 'voice';

/** What a line's button shows. */
export type VoiceState = 'failed' | 'idle' | 'loading' | 'playing';

/**
 * Spoken lines, played through the site's one music player so only one
 * sound plays at a time. Every control of the same file shows the same
 * state. A file downloads on the first press. Hiding the tab pauses the line
 * (no resume), and leaving the page stops it.
 */
export function useVoicePlayer() {
  const player = useMusicPlayer();
  /** The line that is current in the player, if it is a line. */
  const current = computed(() =>
    player.owner.value === OWNER ? player.src.value : null,
  );

  function stateOf(src: null | string): VoiceState {
    if (!src || current.value !== src) return 'idle';
    if (player.error.value) return 'failed';
    if (player.loading.value) return 'loading';
    return player.playing.value ? 'playing' : 'idle';
  }

  function start(src: string, { muted = false } = {}) {
    const failed = stateOf(src) === 'failed';
    player.load(src, { owner: OWNER });
    player.setMuted(muted);
    if (failed) void player.retry();
    else void player.play({ at: 0 });
  }

  /** Stops (and rewinds) the line playing now. */
  function stop() {
    if (!current.value) return;
    player.stop();
    player.setMuted(false);
  }

  /** A button: play, stop while busy, retry after a failure. */
  function toggle(src: string) {
    const state = stateOf(src);
    if (state === 'loading' || state === 'playing') stop();
    else start(src);
  }

  function onVisibility() {
    if (document.hidden && current.value) player.pause();
  }
  onMounted(() => document.addEventListener('visibilitychange', onVisibility));
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    stop();
  });

  return {
    current,
    currentTime: player.currentTime,
    duration: player.duration,
    setMuted: player.setMuted,
    start,
    stateOf,
    stop,
    toggle,
  };
}
