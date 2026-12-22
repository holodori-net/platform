import {
  createMusicPlayer,
  initialPlayerState,
  type MusicPlayer,
  type PlayerAudio,
  type PlayerGraph,
  type PlayerState,
} from '~/utils/music-player';

let player: MusicPlayer | null = null;
const state = shallowRef<PlayerState>(initialPlayerState());

/**
 * Whether songs may play through an audio context. Chromium only: it is
 * where the audio element and Web Audio report different output delays
 * (Android), and on iPhone the ring switch silences Web Audio.
 */
const canRoute = () => 'userAgentData' in navigator;

function createAudio() {
  const audio = new Audio();
  // An audio context only gets the sound of files fetched with CORS.
  if (canRoute()) audio.crossOrigin = 'anonymous';
  return audio as unknown as PlayerAudio;
}

function createGraph(audio: PlayerAudio): null | PlayerGraph {
  if (!canRoute()) return null;
  // Sounds are scheduled ahead, so large, steady blocks cost nothing.
  const context = new AudioContext({ latencyHint: 'playback' });
  context
    .createMediaElementSource(audio as unknown as HTMLAudioElement)
    .connect(context.destination);
  return {
    close: () => void context.close(),
    context,
    heard() {
      const { contextTime = 0, performanceTime = 0 } =
        context.getOutputTimestamp();
      const since = (performance.now() - performanceTime) / 1000;
      return Math.min(context.currentTime, contextTime + since);
    },
    now: () => context.currentTime,
    resume() {
      if (context.state !== 'running') void context.resume();
    },
  };
}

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
      createAudio,
      createGraph,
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
    /** The audio context time a song time is mixed at (see `MusicPlayer`). */
    contextTime: (seconds: number) => player?.contextTime(seconds) ?? null,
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
    /** Plays through an audio context from now on (see `MusicPlayer`). */
    route: () => player?.route() ?? null,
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
