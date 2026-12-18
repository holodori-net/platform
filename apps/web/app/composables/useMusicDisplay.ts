const cookieName = 'hd_music_display';

/**
 * The music list's 顯示 panel (P2MusicFilters 8), in the panel's order:
 * the song info under the jacket, the score efficiency block and the
 * table of credits and other facts.
 */
export const musicDisplayKeys = ['info', 'eff', 'extra'] as const;
export type MusicDisplayKey = (typeof musicDisplayKeys)[number];
export type MusicDisplay = Record<MusicDisplayKey, boolean>;

/** Only the song info is on by default. */
export const defaultMusicDisplay = (): MusicDisplay => ({
  eff: false,
  extra: false,
  info: true,
});

/** A stored value, or the defaults where it is missing or broken. */
export function parseMusicDisplay(raw: unknown): MusicDisplay {
  const display = defaultMusicDisplay();
  if (typeof raw !== 'object' || raw === null) return display;
  for (const key of musicDisplayKeys) {
    const on = (raw as Record<string, unknown>)[key];
    if (typeof on === 'boolean') display[key] = on;
  }
  return display;
}

/**
 * What music cards show. It lives in a cookie, so it applies to every
 * visit on this browser and the server renders it at once.
 */
export function useMusicDisplay() {
  const { clear, set, state } = useCookieSetting(
    cookieName,
    parseMusicDisplay,
    {
      legacyKey: cookieName,
    },
  );
  return {
    display: readonly(state),
    /** The defaults again (P2MusicFilters 8, 重設為預設). */
    reset: clear,
    toggle(key: MusicDisplayKey) {
      set({ ...state.value, [key]: !state.value[key] });
    },
  };
}
