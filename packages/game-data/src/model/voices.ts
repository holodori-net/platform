import type { LocalizedText } from './localized-text.ts';

/** A voice line of the game with what is said in it. */
export interface VoiceLine {
  /** Stored path of the audio (FLAC); null when the asset revision lacks it. */
  audio: null | string;
  id: string;
  /** What the game calls the line. */
  name: LocalizedText;
  /** What is said, in the game's translations. */
  text: LocalizedText;
  /** The Japanese original, kept beside `text` whatever locale is read. */
  textJa: string;
}

/**
 * Where a card's line is heard: on its detail screen, in a live, or once
 * the card has bloomed.
 */
export const cardVoiceKinds = ['detail', 'live', 'bloom'] as const;

export interface CardVoiceLine extends VoiceLine {
  kind: (typeof cardVoiceKinds)[number];
}
