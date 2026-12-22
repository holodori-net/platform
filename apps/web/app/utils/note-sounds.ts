import type { ChartModel } from './chart-layout';

/**
 * The game's live hit sounds (the 「タップ音」 Type 1 set, se_live_default-001),
 * played as if every note were hit PERFECT (P2MusicDetail 12, 音符效果音).
 * Rules from the game's LiveSoundController:
 * - tap, hold start and hold end: note-perfect, plus critical when gold;
 * - flick and hold flick end: flick (critical-flick when gold) plus
 *   note-perfect;
 * - a hold relay: middle;
 * - a loop (critical-long-loop for gold holds) runs while a hold is held.
 * The same sound is not doubled for notes at the same time.
 */
export type NoteSound =
  | 'critical'
  | 'critical-flick'
  | 'critical-long-loop'
  | 'flick'
  | 'middle'
  | 'note-long-loop'
  | 'note-perfect';

/** The stored clips of set 001, by cue (matched by PCM checksum). */
export const noteSoundFiles: Record<NoteSound, string> = {
  critical:
    'objects/1c/1c91a961b27ebf26e745326e02c8dcf4657aa2c5e7f3c770b14a2879ede4a4d1.flac',
  'critical-flick':
    'objects/42/4285d1e554f8a8e73d74361f50c87e95840d84d6cee6343b00fa500b74cc1ab6.flac',
  'critical-long-loop':
    'objects/da/daa31107e5902f985afcee9db52078da3f1c44ac707b101384659df7c4aa1ef3.flac',
  flick:
    'objects/77/77a91a683e6b665a72fb20d61b8d46dba3cbe88ac78514f28341ff770992b28b.flac',
  middle:
    'objects/ca/ca85ea76c25381bd78768bd18d0252c401181c16db752df5b3aacd22677b41cf.flac',
  'note-long-loop':
    'objects/ca/ca688951f4521262b0a626fd79fa2fb4b0ea9f4b2d7de83c86619eec5b9afadc.flac',
  'note-perfect':
    'objects/cb/cb96899d628633b494ca7d4a12414668e2ac5757e29c7ecfe420764365781588.flac',
};

export interface NoteSoundEvent {
  sounds: NoteSound[];
  /** ms from the song start. */
  time: number;
}

export interface NoteSoundHold {
  end: number;
  gold: boolean;
  start: number;
}

export interface NoteSoundPlan {
  events: NoteSoundEvent[];
  holds: NoteSoundHold[];
}

/** The hit sounds of a chart, in time order. */
export function noteSoundPlan(model: ChartModel): NoteSoundPlan {
  const byTime = new Map<number, Set<NoteSound>>();
  const add = (time: number, sound: NoteSound) => {
    let set = byTime.get(time);
    if (!set) byTime.set(time, (set = new Set()));
    set.add(sound);
  };
  for (const note of model.notes) {
    const gold = note.gold || note.goldHold;
    switch (note.kind) {
      case 'flick':
      case 'holdFlickEnd':
        add(note.time, gold ? 'critical-flick' : 'flick');
        add(note.time, 'note-perfect');
        break;
      case 'holdRelay':
        add(note.time, 'middle');
        break;
      default:
        if (gold) add(note.time, 'critical');
        add(note.time, 'note-perfect');
    }
  }
  // Attached relays are hit too, though the preview does not draw them.
  for (const time of model.ticks) add(time, 'middle');
  const events = [...byTime]
    .map(([time, sounds]) => ({ sounds: [...sounds].sort(), time }))
    .sort((a, b) => a.time - b.time);
  const holds = model.holds
    .filter((hold) => hold.points.length > 1)
    .map((hold) => ({
      end: hold.points.at(-1)!.time,
      gold: hold.gold,
      start: hold.points[0]!.time,
    }));
  return { events, holds };
}

/** Index of the first event at or after `time`. */
export function firstEventAt(events: NoteSoundEvent[], time: number) {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (events[mid]!.time < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The stretches during which a loop sounds: overlapping holds share one. */
export function loopSpans(holds: NoteSoundHold[], gold: boolean) {
  const spans: { end: number; start: number }[] = [];
  const kind = holds
    .filter((hold) => hold.gold === gold)
    .sort((a, b) => a.start - b.start);
  for (const { end, start } of kind) {
    const last = spans.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else spans.push({ end, start });
  }
  return spans;
}

/** How far ahead, in seconds of real time, sounds are scheduled. */
const LOOKAHEAD = 0.1;
/** A sound this late (s) is left out: its moment has passed. */
const MAX_LATE = 0.06;
/** The most output delay we make up for (s); more is a bad reading. */
const MAX_LEAD = 0.5;

/**
 * Seconds from now (on the audio clock) at which a sound for `eventMs`
 * must start so it is heard at that point of the song. The song's time
 * already allows for the output delay (what it reports is what is heard),
 * but Web Audio does not: a sound started now is heard `lead` seconds
 * later (a few ms on wired speakers, 150 ms or more on Bluetooth). So it
 * starts that much earlier; one already due starts at once.
 *
 * Only for browsers where the song plays outside the audio context; where
 * it plays inside, no delay has to be guessed (`MusicPlayer.contextTime`).
 */
export function startDelay(
  eventMs: number,
  nowMs: number,
  rate: number,
  lead: number,
) {
  return Math.max(0, (eventMs - nowMs) / 1000 / rate - lead);
}

/** The audio context's delay from a start call to the speaker (s). */
function outputLead(context: AudioContext) {
  const lead = (context.baseLatency || 0) + (context.outputLatency || 0);
  return Number.isFinite(lead) ? Math.min(MAX_LEAD, Math.max(0, lead)) : 0;
}
/**
 * A position that moves more than this (ms × rate) from the last one is a
 * seek. Smaller steps back are the smoothed clock catching up with the
 * audio (its time comes in steps on some browsers): they must not stop the
 * sounds already playing or schedule them a second time.
 */
const JUMP = 400;

/** Whether a move from `last` to `time` (ms) at `rate` is a seek. */
export function isSeek(last: number, time: number, rate: number) {
  const limit = JUMP * Math.max(1, rate);
  return last < 0 || time < last - limit || time > last + limit;
}

/**
 * Plays the hit sounds against the chart's playback position, on the Web
 * Audio clock so they keep their pitch at any playback rate. `update` runs
 * on every animation frame while the song plays; sounds inside the next
 * 100 ms are scheduled ahead so frame timing does not shake them.
 */
export class NoteSoundEngine {
  private buffers: null | Partial<Record<NoteSound, AudioBuffer>> = null;
  private context: AudioContext | null = null;
  private cursor = 0;
  private gain: GainNode | null = null;
  private lastTime = -1;
  private loading: null | Promise<void> = null;
  private loops: { end: number; sound: NoteSound; start: number }[] = [];
  private loopsStarted = new Set<number>();
  /** The context this engine made itself, and so closes. */
  private own: AudioContext | null = null;
  private pending = new Set<AudioBufferSourceNode>();
  private plan: NoteSoundPlan = { events: [], holds: [] };

  private readonly url: (path: string) => string;
  private volume = 1;

  constructor(url: (path: string) => string) {
    this.url = url;
  }

  /** Stops everything and closes the engine's own audio context. */
  dispose() {
    this.stop();
    void this.own?.close();
    this.own = null;
    this.context = null;
  }

  /**
   * Starts loading the clips (once); safe to call again. The sounds play in
   * `shared`, the context the song plays in, or in one of their own.
   */
  load(shared: AudioContext | null = null) {
    this.unlock(shared);
    if (!this.loading && this.context) {
      const context = this.context;
      this.loading = Promise.all(
        (Object.keys(noteSoundFiles) as NoteSound[]).map(async (sound) => {
          const response = await fetch(this.url(noteSoundFiles[sound]));
          if (!response.ok) throw new Error(`${response.status}`);
          const data = await response.arrayBuffer();
          return [sound, await context.decodeAudioData(data)] as const;
        }),
      ).then(
        (entries) => {
          this.buffers = Object.fromEntries(entries);
        },
        () => {
          // Try again on the next load().
          this.loading = null;
        },
      );
    }
    return this.loading ?? Promise.resolve();
  }

  private play(sound: NoteSound, at: number, loopUntil?: number) {
    const { context, gain } = this;
    const buffer = this.buffers?.[sound];
    if (!buffer || !context || !gain) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.onended = () => this.pending.delete(source);
    this.pending.add(source);
    source.loop = loopUntil !== undefined;
    source.start(at);
    if (loopUntil !== undefined) source.stop(loopUntil);
  }

  setPlan(plan: NoteSoundPlan) {
    this.stop();
    this.plan = plan;
    this.loops = [
      ...loopSpans(plan.holds, false).map((span) => ({
        ...span,
        sound: 'note-long-loop' as const,
      })),
      ...loopSpans(plan.holds, true).map((span) => ({
        ...span,
        sound: 'critical-long-loop' as const,
      })),
    ];
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.gain) this.gain.gain.value = volume;
  }

  /** Stops every scheduled sound and loop (pause, seek, toggle off). */
  stop() {
    for (const source of this.pending) source.stop();
    this.pending.clear();
    this.loopsStarted.clear();
    this.lastTime = -1;
  }

  /**
   * Creates or resumes the audio context; call it from a click or key
   * handler, where browsers allow audio to start.
   */
  private unlock(shared: AudioContext | null) {
    if (typeof AudioContext === 'undefined') return;
    const context = shared ?? (this.own ??= new AudioContext());
    if (context !== this.context) {
      this.stop();
      this.context = context;
      this.gain = context.createGain();
      this.gain.gain.value = this.volume;
      this.gain.connect(context.destination);
    }
    if (context.state === 'suspended') void context.resume();
  }

  /**
   * Moves to `time` (ms) at playback `rate`. `contextTime` gives the
   * context time (s) a song time (ms) is mixed at when the song plays in
   * the same context, or null while that is not known yet; without it the
   * output delay the browser reports is used.
   */
  update(
    time: number,
    rate: number,
    contextTime?: (ms: number) => null | number,
  ) {
    const { buffers, context } = this;
    if (!buffers || !context) return;
    if (context.state === 'suspended') void context.resume();
    const now = context.currentTime;
    const lead = outputLead(context);
    const startAt =
      contextTime ?? ((ms: number) => now + startDelay(ms, time, rate, lead));
    if (startAt(time) === null) return;
    const { events } = this.plan;
    if (isSeek(this.lastTime, time, rate)) {
      // A start or a seek: carry on from here without the sounds passed.
      this.stop();
      this.cursor = firstEventAt(events, time);
    }
    this.lastTime = time;
    for (; this.cursor < events.length; this.cursor += 1) {
      const event = events[this.cursor]!;
      const at = startAt(event.time)!;
      if (at >= now + LOOKAHEAD) break;
      if (at < now - MAX_LATE) continue;
      for (const sound of event.sounds) this.play(sound, Math.max(now, at));
    }
    this.loops.forEach((loop, index) => {
      if (loop.end <= time || this.loopsStarted.has(index)) return;
      const at = startAt(loop.start)!;
      if (at >= now + LOOKAHEAD) return;
      this.loopsStarted.add(index);
      // Real time from now on: the delay cancels out between both ends.
      const length = (loop.end - Math.max(loop.start, time)) / 1000 / rate;
      const until = contextTime
        ? contextTime(loop.end)!
        : Math.max(now, at) + length;
      if (until > now) this.play(loop.sound, Math.max(now, at), until);
    });
  }
}
