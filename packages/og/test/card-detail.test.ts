import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  bloomStages,
  skillEffectTypes,
  skillTextSegments,
  skillUnlockStage,
} from '../src/card-detail.ts';

const potentials = [
  { effectType: 1, upgradeCount: 1, value: 2 },
  { effectType: 4, upgradeCount: 2, value: 100 },
  { effectType: 3, upgradeCount: 3, value: 2 },
  { effectType: 2, upgradeCount: 4, value: 2 },
  { effectType: 5, upgradeCount: 5, value: 2 },
];

test('bloomStages lists what every stage adds', () => {
  assert.deepEqual(bloomStages(potentials), [
    { effects: [{ kind: 'skill', level: 2, skill: 'active' }], stage: 1 },
    { effects: [{ kind: 'stats', percent: 10 }], stage: 2 },
    { effects: [{ kind: 'skill', level: 2, skill: 'special' }], stage: 3 },
    { effects: [{ kind: 'skill', level: 2, skill: 'passive' }], stage: 4 },
    { effects: [{ kind: 'skill', level: 2, skill: 'connect' }], stage: 5 },
  ]);
});

test('bloomStages skips effect types it does not know', () => {
  assert.deepEqual(
    bloomStages([{ effectType: 99, upgradeCount: 1, value: 1 }]),
    [],
  );
});

test('skillUnlockStage finds the stage a skill level starts at', () => {
  assert.equal(skillUnlockStage(potentials, 'active', 1), 0);
  assert.equal(skillUnlockStage(potentials, 'active', 2), 1);
  assert.equal(skillUnlockStage(potentials, 'connect', 2), 5);
  assert.equal(skillUnlockStage(potentials, 'passive', 3), null);
});

test('skillTextSegments marks the numbers that differ from the level before', () => {
  assert.deepEqual(
    skillTextSegments(
      '在 11 秒內，分數加成效果130%、機率提升45%',
      '在 11 秒內，分數加成效果110%、機率提升35%',
    ),
    [
      { text: '在 ' },
      { text: '11' },
      { text: ' 秒內，分數加成效果' },
      { raised: true, text: '130' },
      { text: '%、機率提升' },
      { raised: true, text: '45' },
      { text: '%' },
    ],
  );
});

test('skillTextSegments keeps attribute names and leaves a first level unmarked', () => {
  assert.deepEqual(
    skillTextSegments('2名[attribute=cute]可愛類型[/attribute]提升23%'),
    [
      { text: '2' },
      { text: '名' },
      { attribute: 'cute', text: '可愛類型' },
      { text: '提升' },
      { text: '23' },
      { text: '%' },
    ],
  );
});

test('skillTextSegments marks nothing when the texts have different shapes', () => {
  const segments = skillTextSegments('提升30%，持續 5 秒', '提升20%');
  assert.equal(
    segments.some((segment) => segment.raised),
    false,
  );
});

test("skillTextSegments follows the game's highlight marks", () => {
  assert.deepEqual(skillTextSegments('效果提升[highlight]200[/highlight]%'), [
    { text: '效果提升' },
    { raised: true, text: '200' },
    { text: '%' },
  ]);
});

test('skillEffectTypes reads the first effect of every skill level', () => {
  const types = skillEffectTypes(
    {
      liveActiveSkillId: 'active',
      livePassiveSkillId: 'passive',
      liveSpecialSkillId: 'special',
    },
    {
      activeEffects: {
        a1: [{ type: 1 }],
        s1: [{ type: 5 }, { type: 6 }],
      },
      activeSkills: {
        active: [
          { level: 1, liveActiveSkillEffectGroupId: 'a1' },
          { level: 2, liveActiveSkillEffectGroupId: 'missing' },
        ],
      },
      effects: { p1: [{ type: 5 }] },
      passiveSkills: {
        passive: [{ level: 1, livePassiveSkillEffectGroupId: 'p1' }],
      },
      specialSkills: {
        special: [{ level: 2, liveActiveSkillEffectGroupId: 's1' }],
      },
    },
  );
  assert.deepEqual(types, {
    active: { 1: 1 },
    passive: { 1: 5 },
    special: { 2: 5 },
  });
});
