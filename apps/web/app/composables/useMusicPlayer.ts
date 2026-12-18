import {
  createMusicPlayer,
  initialPlayerState,
  type MusicPlayer,
  type PlayerAudio,
  type PlayerState,
} from '~/utils/music-player';

let player: MusicPlayer | null = null;
const state = shallowRef<PlayerState>(initialPlayerState());

/**
 * The site's one music player (試聽副歌, chart playback, the MV's music):
 * playing a song stops whatever played before. State is read-only refs;
 * on the server everything is idle and the methods do nothing.
 *
 * - `load(src, { musicId, owner })` makes `src` current (a no-op for the
 *   current source); the audio downloads on the first `play`.
 * - `play({ at, end })` plays from `at` seconds, pausing at `end`.
 * - Leaving the page (another path) stops the player.
 */
export function useMusicPlayer() {
  if (import.meta.client && !player) {
    player = createMusicPlayer({
      clearTimeout: (handle) => clearTimeout(handle),
      createAudio: () => new Audio() as unknown as PlayerAudio,
      onChange: (next) => (state.value = next),
      setTimeout: (run, ms) => setTimeout(run, ms),
    });
    useRouter().afterEach((to, from) => {
      if (to.path !== from.path) player?.stop();
    });
  }
  const read = <K extends keyof PlayerState>(key: K) =>
    computed(() => state.value[key]);
  return {
    currentTime: read('currentTime'),
    duration: read('duration'),
    error: read('error'),
    load: (...args: Parameters<MusicPlayer['load']>) => player?.load(...args),
    loading: read('loading'),
    muted: read('muted'),
    musicId: read('musicId'),
    owner: read('owner'),
    pause: () => player?.pause(),
    play: (...args: Parameters<MusicPlayer['play']>) => player?.play(...args),
    playing: read('playing'),
    /** The position now in seconds, read per frame (see `MusicPlayer.position`). */
    position: () => player?.position() ?? state.value.currentTime,
    rate: read('rate'),
    retry: () => player?.retry(),
    seek: (seconds: number) => player?.seek(seconds),
    setMuted: (muted: boolean) => player?.setMuted(muted),
    setRate: (...args: Parameters<MusicPlayer['setRate']>) =>
      player?.setRate(...args),
    setVolume: (volume: number) => player?.setVolume(volume),
    src: read('src'),
    /** The whole state at once. */
    state: readonly(state),
    stop: () => player?.stop(),
    toggle: () => player?.toggle(),
    volume: read('volume'),
  };
}
