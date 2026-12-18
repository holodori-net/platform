import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CardItem, CardSkillText } from '../app/utils/api-types.ts';

import {
  shapeCells,
  shapeKey,
  shapeOrder,
} from '../app/utils/connect-shapes.ts';
import {
  cardSkillMatches,
  kindId,
  skillCores,
  skillFacts,
  type SkillFilter,
  skillMatches,
  type SkillsPayload,
} from '../app/utils/skill-facets.ts';

const described = (type: string, params: Record<string, unknown> = {}) => ({
  params,
  templateId: `${type}:abc`,
});
const ref = (kind: string, id: string) => ({ id, kind });

// One card: a score-up active skill, a technique-up passive for the cute
// type once two cute members are in the deck, and an all-stats leader skill.
const skills: SkillsPayload = {
  activeEffects: {
    'ae-score': [
      { description: described('activeEffect:1', { percent: 60 }), type: 1 },
    ],
  },
  activeSkills: {
    'as-1': [
      { level: 1, liveActiveSkillEffectGroupId: 'ae-score' },
      { level: 2, liveActiveSkillEffectGroupId: 'ae-score' },
    ],
  },
  effects: {
    'e-all': [
      {
        description: described('effect:8', {
          percent: 15,
          target: ref('target', 't-all'),
        }),
        type: 8,
      },
    ],
    'e-tech': [
      {
        description: described('effect:5', {
          percent: 43,
          target: ref('target', 't-cute'),
        }),
        type: 5,
      },
    ],
  },
  leaderSkills: { 'ls-1': { livePassiveSkillEffectGroupId: 'e-all' } },
  passiveSkills: {
    'ps-1': [
      {
        level: 1,
        livePassiveSkillEffectGroupId: 'e-tech',
        liveSkillTriggerGroupId: 'tr-cute',
      },
    ],
  },
  specialSkills: {},
  targets: [
    { description: described('target:2'), id: 't-all' },
    {
      description: described('target:5', {
        attribute: ref('attribute', 'cute'),
      }),
      id: 't-cute',
    },
  ],
  triggers: {
    'tr-cute': [
      {
        description: described('trigger:8', {
          attribute: ref('attribute', 'cute'),
        }),
      },
    ],
  },
};
const card = {
  costumeId: 'cos-1',
  id: 'card-1',
  liveActiveSkillId: 'as-1',
  livePassiveSkillId: 'ps-1',
  liveSpecialSkillId: null,
} as unknown as CardItem;
const texts: Record<string, CardSkillText> = {
  'card-1': {
    active: [
      { level: 1, text: 'score up 50%' },
      { level: 2, text: 'score up 60%' },
    ],
    leader: 'all stats up 15%',
    passive: [
      { level: 1, text: '[attribute=cute]cute[/attribute] technique up 43%' },
    ],
    special: [],
  },
};
const cores = skillCores([card], skills, {
  'cos-1': { leaderSkillId: 'ls-1' },
});
const facts = skillFacts(cores, texts)['card-1']!;
const filter = (patch: Partial<SkillFilter>): SkillFilter => ({
  cond: [],
  eff: [],
  skx: [],
  slot: [],
  sq: '',
  tgt: [],
  ...patch,
});

test('skill cores read effects, conditions, targets and values at the top level', () => {
  assert.deepEqual(cores['card-1'], [
    {
      conditions: [],
      effects: ['score'],
      slot: 'active',
      targets: [],
      value: 60,
    },
    {
      conditions: ['attr:cute'],
      effects: ['technique'],
      slot: 'passive',
      targets: ['attr:cute'],
      value: 43,
    },
    {
      conditions: [],
      effects: ['all'],
      slot: 'leader',
      targets: ['all'],
      value: 15,
    },
  ]);
  assert.equal(facts[0]!.text, 'score up 60%');
  assert.equal(facts[2]!.text, 'all stats up 15%');
});

test('an empty skills payload gives no skills, not an error', () => {
  assert.deepEqual(skillCores([card], {}, {}), { 'card-1': [] });
});

test('groups AND together, values inside a group OR', () => {
  const [, passive] = facts;
  assert.ok(skillMatches(passive!, filter({ eff: ['technique', 'sense'] })));
  assert.ok(
    skillMatches(passive!, filter({ eff: ['technique'], tgt: ['attr:cute'] })),
  );
  assert.ok(
    !skillMatches(passive!, filter({ eff: ['technique'], slot: ['active'] })),
  );
  // `skip` leaves out one group, for that group's own counts.
  assert.ok(
    skillMatches(passive!, filter({ eff: ['technique'], slot: ['active'] }), {
      skip: 'slot',
    }),
  );
});

test('the text search ignores markup and case; excluded kinds drop out', () => {
  const [, passive] = facts;
  assert.ok(skillMatches(passive!, filter({ sq: 'CUTE technique' })));
  assert.ok(!skillMatches(passive!, filter({ sq: 'attribute' })));
  const skx = [kindId(passive!.kind)];
  assert.ok(!skillMatches(passive!, filter({ eff: ['technique'], skx })));
  assert.ok(
    skillMatches(passive!, filter({ eff: ['technique'], skx }), {
      kinds: false,
    }),
  );
});

test('a card matches when one of its skills does, or when nothing is set', () => {
  assert.ok(cardSkillMatches(facts, filter({})));
  assert.ok(cardSkillMatches(facts, filter({ tgt: ['all'] })));
  assert.ok(!cardSkillMatches(facts, filter({ eff: ['life'] })));
  assert.ok(!cardSkillMatches(undefined, filter({ eff: ['score'] })));
});

test('kind ids are short and stable', () => {
  assert.equal(kindId('passive\u0000x'), kindId('passive\u0000x'));
  assert.notEqual(kindId('passive\u0000x'), kindId('active\u0000x'));
  assert.match(kindId('passive\u0000x'), /^[0-9a-z]{1,7}$/);
});

test('connect shapes: URL keys, order and the 5×5 picture', () => {
  const key = shapeKey('skill_tree_connect_effect_extent-center_area-001');
  assert.equal(key, 'center_area-001');
  assert.deepEqual(
    ['card_area-004', 'zz', 'center_area-005'].sort(shapeOrder),
    ['center_area-005', 'card_area-004', 'zz'],
  );
  // The cross below the card: the card one row from the top, as drawn in
  // P1ConnectFilter.
  const { cells, size } = shapeCells([
    { x: 0, y: 1 },
    { x: -1, y: 2 },
    { x: 0, y: 2 },
    { x: 1, y: 2 },
    { x: 0, y: 3 },
  ]);
  assert.equal(size, 5);
  const origin = cells.find((cell) => cell.origin)!;
  assert.deepEqual([origin.column, origin.row], [2, 1]);
  assert.equal(cells.filter((cell) => cell.on).length, 5);
});
