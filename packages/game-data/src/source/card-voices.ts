import { and, asc, inArray, isNotNull, like } from 'drizzle-orm';

import type { LocalizedText } from '../model/localized-text.ts';
import type { CardVoiceLine } from '../model/voices.ts';
import type { GameDatabase } from './database.ts';

import { gameLocales } from '../language.ts';
import { cardVoiceKinds } from '../model/voices.ts';
import {
  characterVoice,
  langCharacterVoice,
} from './schema/character-voices.ts';

/** A card's voice line by the id of its sound bank, before the paths. */
export type CardVoiceSource = Omit<CardVoiceLine, 'audio'> & {
  voiceAssetId: null | string;
};

/** The condition of the voices a card brings: having obtained it. */
export const OBTAINED = 'cd-obtain-';
const LIVE_CATEGORY = 'character_voice_category-live';

/** The game names a card's line `【{card} {member}】{line}`. */
export const lineName = (name: string) => name.replace(/^【.*】/s, '').trim();

/**
 * The voice lines each card brings, by card id, as the game's voice list
 * shows them: the line of the detail screen, those heard in a live, then one
 * per bloom stage, each in the game's order. Lines outside the list's
 * categories (the exchanges between two members) are left out.
 */
export function readCardVoices(
  database: GameDatabase,
  detailVoiceIds: ReadonlySet<string>,
): Map<string, CardVoiceSource[]> {
  const listed = and(
    like(characterVoice.viewConditionGroupId, `${OBTAINED}card-%`),
    isNotNull(characterVoice.characterVoiceCategoryId),
  );
  const rows = database
    .select()
    .from(characterVoice)
    .where(listed)
    .orderBy(asc(characterVoice.order), asc(characterVoice.id))
    .all();
  const texts = new Map<string, Map<string, string>>();
  for (const { id, language, text } of database
    .select()
    .from(langCharacterVoice)
    .where(
      inArray(
        langCharacterVoice.id,
        database
          .select({ id: characterVoice.nameLangId })
          .from(characterVoice)
          .where(listed)
          .union(
            database
              .select({ id: characterVoice.textLangId })
              .from(characterVoice)
              .where(listed),
          ),
      ),
    )
    .all()) {
    const found = texts.get(id) ?? new Map<string, string>();
    if (text !== null) found.set(language, text);
    texts.set(id, found);
  }

  const voices = new Map<string, CardVoiceSource[]>();
  for (const row of rows) {
    // A translation the game has not written yet is empty: a voice line is
    // no reason to stop the build, and readers fall back to the Japanese.
    const read = (langId: null | string, clean = (value: string) => value) =>
      Object.fromEntries(
        gameLocales.map((locale) => [
          locale,
          clean(texts.get(langId ?? '')?.get(locale) ?? ''),
        ]),
      ) as LocalizedText;
    const text = read(row.textLangId);
    const cardId = row.viewConditionGroupId!.slice(OBTAINED.length);
    const lines = voices.get(cardId) ?? [];
    lines.push({
      id: row.id,
      kind: detailVoiceIds.has(row.id)
        ? 'detail'
        : row.characterVoiceCategoryId === LIVE_CATEGORY
          ? 'live'
          : 'bloom',
      name: read(row.nameLangId, lineName),
      text,
      textJa: text.jpn,
      voiceAssetId: row.voiceAssetId,
    });
    voices.set(cardId, lines);
  }
  for (const lines of voices.values())
    lines.sort(
      (a, b) => cardVoiceKinds.indexOf(a.kind) - cardVoiceKinds.indexOf(b.kind),
    );
  return voices;
}
