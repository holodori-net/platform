import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildCardSkillTexts } from '../src/model/cards/skill-texts.ts';
import { cardItem, emptySkills, text } from './fixtures.ts';

const passiveLevel = (level: number) => ({
  additionalLivePassiveSkillEffectGroupId: null,
  additionalLiveSkillTriggerGroupId: null,
  level,
  livePassiveSkillEffectGroupId: `effect-${level}`,
  livePassiveSkillId: 'passive-a',
  liveSkillTriggerGroupId: null,
});
const up = (value: number) => ({
  description: { params: { value }, templateId: 'up' },
  type: 1,
});

test('skill texts are composed per level in every locale, lowest level first', () => {
  const card = cardItem('a', { costumeId: 'cos-a' });
  const texts = buildCardSkillTexts({
    cards: [card, cardItem('b')],
    costumes: {
      'cos-a': { leaderSkillId: 'leader-a', name: text('衣装') },
    },
    skills: {
      ...emptySkills(),
      catalog: {
        labels: { attribute: {}, character: {}, group: {}, judgement: {} },
        templates: {
          up: {
            parameters: ['value'],
            text: text(
              '[attribute=cute]キュート[/attribute]が{value}%UP',
              '[attribute=cute]Cute[/attribute] UP {value}%',
            ),
          },
        },
      },
      effects: { 'effect-1': [up(23)], 'effect-2': [up(30)] },
      leaderSkills: {
        'leader-a': {
          additionalLivePassiveSkillEffectGroupId: null,
          additionalLiveSkillTriggerGroupId: null,
          id: 'leader-a',
          livePassiveSkillEffectGroupId: 'effect-2',
          liveSkillTriggerGroupId: null,
        },
      },
      passiveSkills: { 'passive-a': [passiveLevel(2), passiveLevel(1)] },
    },
  });
  assert.deepEqual(texts.a, {
    active: [],
    leader: text(
      '[attribute=cute]キュート[/attribute]が30%UP',
      '[attribute=cute]Cute[/attribute] UP 30%',
    ),
    passive: [
      {
        level: 1,
        text: text(
          '[attribute=cute]キュート[/attribute]が23%UP',
          '[attribute=cute]Cute[/attribute] UP 23%',
        ),
      },
      {
        level: 2,
        text: text(
          '[attribute=cute]キュート[/attribute]が30%UP',
          '[attribute=cute]Cute[/attribute] UP 30%',
        ),
      },
    ],
    special: [],
  });
  // A card without skill rows or a costume still has an entry.
  assert.deepEqual(texts.b, {
    active: [],
    leader: null,
    passive: [],
    special: [],
  });
});

test('a text that cannot be composed is empty', () => {
  const texts = buildCardSkillTexts({
    cards: [cardItem('a')],
    costumes: {},
    skills: {
      ...emptySkills(),
      passiveSkills: { 'passive-a': [passiveLevel(1)] },
    },
  });
  assert.deepEqual(texts.a?.passive, [{ level: 1, text: text('') }]);
});
