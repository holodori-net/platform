import { type GameLocale, gameLocales } from '@holodori/game-data';

const localeSet = new Set<string>(gameLocales);

/** An object with exactly the game locales as keys and text (or null) values. */
function isLocalized(value: object): value is Record<GameLocale, unknown> {
  const keys = Object.keys(value);
  return (
    keys.length === gameLocales.length &&
    keys.every((key) => localeSet.has(key)) &&
    Object.values(value).every(
      (text) => text === null || typeof text === 'string',
    )
  );
}

/**
 * Replaces every localized text (`{ jpn, eng, ... }`) in `value` with its
 * text in `locale`, so a response carries one language.
 */
export function projectLocale(value: unknown, locale: GameLocale): unknown {
  if (Array.isArray(value))
    return value.map((item) => projectLocale(item, locale));
  if (value === null || typeof value !== 'object') return value;
  if (isLocalized(value)) {
    // The game leaves some texts empty in some locales; fall back as it does.
    for (const candidate of [locale, 'jpn', 'eng'] as const) {
      const text = value[candidate];
      if (text) return text;
    }
    return value[locale];
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      projectLocale(item, locale),
    ]),
  );
}
