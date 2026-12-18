import type { LocalizedText } from '../localized-text.ts';
import type {
  CardListPayload,
  CardSkillText,
  CardSkillTextLevel,
} from './list-data.ts';

import { type GameLocale, gameLocales } from '../../language.ts';
import {
  composeActiveSkillDescription,
  composeCostumeSkillDescription,
  composePassiveSkillDescription,
  composeSpecialSkillDescription,
} from '../live-skill-description.ts';

type SkillTextSource = Pick<CardListPayload, 'skills'> & {
  costumes: Record<string, { leaderSkillId: string | null }>;
};

type SkillTextCard = Pick<
  CardListPayload['cards'][number],
  | 'costumeId'
  | 'liveActiveSkillId'
  | 'livePassiveSkillId'
  | 'liveSpecialSkillId'
>;

function localized(
  compose: (locale: GameLocale) => string | null,
): LocalizedText {
  return Object.fromEntries(
    gameLocales.map((locale) => [locale, compose(locale) ?? '']),
  ) as LocalizedText;
}

function levels<T extends { level: number }>(
  rows: readonly T[] | undefined,
  compose: (row: T, locale: GameLocale) => string | null,
): CardSkillTextLevel[] {
  return [...(rows ?? [])]
    .sort((left, right) => left.level - right.level)
    .map((row) => ({
      level: row.level,
      text: localized((locale) => compose(row, locale)),
    }));
}

/** Composes the texts of one card's skills, in every game locale. */
export function buildCardSkillText(
  card: SkillTextCard,
  { costumes, skills }: SkillTextSource,
): CardSkillText {
  const leaderSkillId = costumes[card.costumeId ?? '']?.leaderSkillId;
  const leaderSkill = leaderSkillId
    ? skills.leaderSkills[leaderSkillId]
    : undefined;
  return {
    active: levels(skills.activeSkills[card.liveActiveSkillId], (row, locale) =>
      composeActiveSkillDescription(row, skills, locale, undefined, 'display'),
    ),
    leader: leaderSkill
      ? localized((locale) =>
          composeCostumeSkillDescription(leaderSkill, skills, locale),
        )
      : null,
    passive: levels(
      skills.passiveSkills[card.livePassiveSkillId],
      (row, locale) =>
        composePassiveSkillDescription(
          row,
          skills,
          locale,
          undefined,
          'display',
        ),
    ),
    special: levels(
      skills.specialSkills[card.liveSpecialSkillId],
      (row, locale) =>
        composeSpecialSkillDescription(
          row,
          skills,
          locale,
          undefined,
          'display',
        ),
    ),
  };
}

/** `buildCardSkillText` for every card of a list, keyed by card id. */
export function buildCardSkillTexts(
  payload: Pick<CardListPayload, 'cards' | 'costumes' | 'skills'>,
): Record<string, CardSkillText> {
  return Object.fromEntries(
    payload.cards.map((card) => [card.id, buildCardSkillText(card, payload)]),
  );
}
