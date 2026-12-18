/** Playback speeds the chart player offers (the pitch stays the same). */
export const playerRates = [1, 0.75, 0.5, 0.25] as const;
export type PlayerRate = (typeof playerRates)[number];

/** The part of an audio element the player drives (a fake in tests). */
export interface PlayerAudio {
  addEventListener(type: string, listener: () => void): void;
  currentTime: number;
  duration: number;
  error: unknown;
  load(): void;
  muted: boolean;
  pause(): void;
  paused: boolean;
  play(): Promise<void>;
  playbackRate: number;
  preload: string;
  preservesPitch: boolean;
  readyState: number;
  removeAttribute(name: string): void;
  src: string;
  volume: number;
}

/** What the player shows: one song at a time, site-wide. */
export interface PlayerState {
  /** Seconds; NaN-free (0 until the audio knows). */
  currentTime: number;
  duration: number;
  /** True after the audio failed to load or play. */
  error: boolean;
  /** True while the audio is fetching data it needs to play. */
  loading: boolean;
  musicId: null | string;
  muted: boolean;
  /** Who started the current audio: 'chorus', 'chart', 'mv', … */
  owner: null | string;
  playing: boolean;
  rate: PlayerRate;
  src: null | string;
  volume: number;
}

export interface PlayOptions {
  /** Seconds to start from; the current position when left out. */
  at?: number;
  /** Seconds where playback pauses by itself (the chorus range). */
  end?: number;
}

export const initialPlayerState = (): PlayerState => ({
  currentTime: 0,
  duration: 0,
  error: false,
  loading: false,
  muted: false,
  musicId: null,
  owner: null,
  playing: false,
  rate: 1,
  src: null,
  volume: 1,
});

const HAVE_FUTURE_DATA = 3;

/**
 * How far, in seconds of the song, the music heard runs behind the audio
 * element's `currentTime` at a playback rate: Chromium reports the position
 * it has handed to its audio pipeline, which still holds about 90 ms at 1x
 * (measured on a desktop recording and in Chromium), less at slower rates.
 * The chart playhead and its note sounds follow the music heard.
 */
export function heardDelay(rate: number) {
  return (0.034 + 0.052 * rate) * rate;
}

/** How long the audio may stay loading before the player shows an error. */
export const LOAD_TIMEOUT_MS = 10_000;

const finite = (value: number) => (Number.isFinite(value) ? value : 0);
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * One shared audio player: loading another song stops the one before, so
 * only one thing plays at a time (試聽副歌, chart playback and the MV's
 * music use the same element). The audio is fetched on the first play,
 * not on `load`. `onChange` gets the new state after every change.
 */
export function createMusicPlayer(deps: {
  clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
  createAudio: () => PlayerAudio;
  onChange: (state: PlayerState) => void;
  setTimeout: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
}) {
  const state = initialPlayerState();
  let audio: null | PlayerAudio = null;
  let end: null | number = null;
  let stall: null | ReturnType<typeof setTimeout> = null;

  /** Loading for longer than `LOAD_TIMEOUT_MS` counts as a failure. */
  const watchStall = () => {
    if (state.loading && stall === null)
      stall = deps.setTimeout(() => {
        stall = null;
        if (!state.loading) return;
        audio?.pause();
        Object.assign(state, { error: true, loading: false, playing: false });
        emit();
      }, LOAD_TIMEOUT_MS);
    if (!state.loading && stall !== null) {
      deps.clearTimeout(stall);
      stall = null;
    }
  };
  const emit = () => {
    watchStall();
    deps.onChange({ ...state });
  };
  const sync = () => {
    if (!audio) return;
    state.currentTime = finite(audio.currentTime);
    if (finite(audio.duration) > 0) state.duration = audio.duration;
    state.playing = !audio.paused;
  };

  function element(): PlayerAudio {
    if (audio) return audio;
    const created = deps.createAudio();
    created.preload = 'none';
    created.preservesPitch = true;
    const on = (type: string, run: () => void) =>
      created.addEventListener(type, () => {
        run();
        emit();
      });
    on('timeupdate', () => {
      sync();
      if (end !== null && state.currentTime >= end) {
        end = null;
        created.pause();
        state.playing = false;
      }
    });
    on('durationchange', sync);
    on('loadedmetadata', sync);
    on('playing', () => {
      state.loading = false;
      state.error = false;
      sync();
    });
    on('waiting', () => (state.loading = true));
    on('canplay', () => (state.loading = false));
    on('pause', sync);
    on('ended', () => {
      end = null;
      sync();
    });
    on('error', () => {
      // Clearing `src` on `load()` fires an error with no source: not a failure.
      if (!state.src) return;
      state.error = true;
      state.loading = false;
      state.playing = false;
    });
    audio = created;
    return created;
  }

  return {
    /**
     * Makes `src` the current audio; a no-op when it already is (whoever
     * loaded it). A different song stops the one playing.
     */
    load(src: string, options: { musicId?: string; owner?: string } = {}) {
      if (state.src === src) {
        state.owner = options.owner ?? state.owner;
        emit();
        return;
      }
      const el = element();
      el.pause();
      end = null;
      el.src = src;
      el.preload = 'none';
      Object.assign(state, {
        currentTime: 0,
        duration: 0,
        error: false,
        loading: false,
        musicId: options.musicId ?? null,
        owner: options.owner ?? null,
        playing: false,
        src,
      });
      emit();
    },
    pause() {
      audio?.pause();
      // A pause while the audio still loads ends the wait (and its timeout).
      state.loading = false;
      sync();
      emit();
    },
    /** Starts (or continues) playback, from `at` when given. */
    async play(options: PlayOptions = {}) {
      if (!state.src) return;
      const el = element();
      if (options.at !== undefined) {
        el.currentTime = Math.max(0, options.at);
        state.currentTime = el.currentTime;
      }
      end = options.end ?? null;
      // A new source resets the element's rate; keep the visitor's choice.
      el.playbackRate = state.rate;
      el.preservesPitch = true;
      state.loading = el.readyState < HAVE_FUTURE_DATA;
      state.error = false;
      state.playing = true;
      emit();
      try {
        await el.play();
        sync();
      } catch (error) {
        // A newer `load` or `pause` interrupting this play is not a failure.
        if ((error as { name?: string })?.name !== 'AbortError')
          state.error = true;
        state.playing = false;
        state.loading = false;
      }
      emit();
    },
    /** Loads the same source again after a failure. */
    async retry() {
      if (!state.src || !audio) return;
      const at = state.currentTime;
      audio.load();
      state.error = false;
      emit();
      await this.play({ at });
    },
    seek(seconds: number) {
      if (!state.src) return;
      const el = element();
      const max = state.duration > 0 ? state.duration : Infinity;
      el.currentTime = clamp(seconds, 0, max);
      state.currentTime = el.currentTime;
      emit();
    },
    setMuted(muted: boolean) {
      state.muted = muted;
      element().muted = muted;
      emit();
    },
    setRate(rate: PlayerRate) {
      state.rate = rate;
      element().playbackRate = rate;
      emit();
    },
    setVolume(volume: number) {
      state.volume = clamp(volume, 0, 1);
      element().volume = state.volume;
      if (state.volume > 0 && state.muted) this.setMuted(false);
      emit();
    },
    /**
     * The position now, in seconds. `state.currentTime` follows
     * `timeupdate` (a few times a second); this reads the element itself,
     * for a playhead drawn on every frame.
     */
    position(): number {
      return audio ? finite(audio.currentTime) : state.currentTime;
    },
    get state(): Readonly<PlayerState> {
      return state;
    },
    /** Stops and forgets the current audio (leaving the page). */
    stop() {
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      end = null;
      Object.assign(state, initialPlayerState(), {
        muted: state.muted,
        rate: state.rate,
        volume: state.volume,
      });
      emit();
    },
    /** Plays when paused, pauses when playing. */
    async toggle() {
      if (state.playing) this.pause();
      else await this.play();
    },
  };
}

export type MusicPlayer = ReturnType<typeof createMusicPlayer>;
