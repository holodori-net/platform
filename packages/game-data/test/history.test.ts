import { stableJson } from '@holodori/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyCardHistory, cardChanges } from '../src/model/cards/history.ts';
import { cardItem, cardList, text } from './fixtures.ts';

const build = { builtAt: '2026-12-20T00:00:00.000Z', masterVersion: 'new' };
const dates = (list: ReturnType<typeof cardList>) =>
  Object.fromEntries(
    list.cards.map((card) => [card.id, [card.addedAt, card.removedAt]]),
  );

test('without an earlier build no date is known', () => {
  const list = cardList([cardItem('a')]);
  assert.deepEqual(applyCardHistory(list, undefined, build), {
    carried: [],
    list,
  });
});

test('against another version, new cards are added and missing ones removed', () => {
  const costume = { leaderSkillId: null, name: text('衣装') };
  const baseline = {
    builtAt: '2026-12-10T00:00:00.000Z',
    list: cardList(
      [
        cardItem('a'),
        cardItem('b', {
          addedAt: '2026-12-05T00:00:00.000Z',
          costumeId: 'cos-b',
          skillTreeConnectEffectId: 'connect-b',
        }),
      ],
      {
        connectEffects: {
          'connect-b': [
            { description: text('範囲'), extentGroupId: 'extent-b', level: 1 },
          ],
        },
        connectExtents: { 'extent-b': [{ x: 0, y: 1 }] },
        costumes: { 'cos-b': costume },
      },
    ),
    masterVersion: 'old',
  };
  const { carried, list } = applyCardHistory(
    cardList([cardItem('a'), cardItem('c')]),
    baseline,
    build,
  );
  assert.deepEqual(carried, ['b']);
  assert.deepEqual(dates(list), {
    a: [null, null],
    b: ['2026-12-05T00:00:00.000Z', build.builtAt],
    c: [build.builtAt, null],
  });
  // What a removed card shows comes along; its raw skill rows do not.
  assert.deepEqual(list.costumes, { 'cos-b': costume });
  assert.deepEqual(Object.keys(list.connectEffects), ['connect-b']);
  assert.deepEqual(list.connectExtents, { 'extent-b': [{ x: 0, y: 1 }] });
  assert.deepEqual(Object.keys(list.searchTextByCardId), ['a', 'c', 'b']);
  assert.deepEqual(Object.keys(list.skillTexts), ['a', 'c', 'b']);
});

test('a rebuild of the same version keeps its dates and removed cards', () => {
  const baseline = {
    builtAt: '2026-12-10T00:00:00.000Z',
    list: cardList([
      cardItem('a', { addedAt: '2026-12-05T00:00:00.000Z' }),
      cardItem('gone', { removedAt: '2026-12-08T00:00:00.000Z' }),
    ]),
    masterVersion: 'new',
  };
  const { carried, list } = applyCardHistory(
    cardList([cardItem('a'), cardItem('b')]),
    baseline,
    build,
  );
  assert.deepEqual(carried, ['gone']);
  assert.deepEqual(dates(list), {
    a: ['2026-12-05T00:00:00.000Z', null],
    // Not in the baseline, but the same master: no date can be told.
    b: [null, null],
    gone: [null, '2026-12-08T00:00:00.000Z'],
  });
});

test('a card that returns to master is no longer removed', () => {
  const baseline = {
    builtAt: '2026-12-10T00:00:00.000Z',
    list: cardList([
      cardItem('a', {
        addedAt: '2026-12-01T00:00:00.000Z',
        removedAt: '2026-12-08T00:00:00.000Z',
      }),
    ]),
    masterVersion: 'old',
  };
  const { carried, list } = applyCardHistory(
    cardList([cardItem('a')]),
    baseline,
    build,
  );
  assert.deepEqual(carried, []);
  assert.deepEqual(dates(list), { a: ['2026-12-01T00:00:00.000Z', null] });
});

test('changes list added, changed and removed cards against the earlier list', () => {
  const previous = cardList([
    cardItem('same'),
    cardItem('stats', { total: 3 }),
    cardItem('text'),
    cardItem('gone'),
    cardItem('long-gone', { removedAt: '2026-11-01T00:00:00.000Z' }),
    cardItem('back', { removedAt: '2026-11-01T00:00:00.000Z' }),
  ]);
  const list = cardList([
    // Dates alone are not a change.
    cardItem('same', { addedAt: '2026-12-01T00:00:00.000Z' }),
    cardItem('stats', { total: 4 }),
    cardItem('text'),
    cardItem('new'),
    cardItem('back'),
    cardItem('gone', { removedAt: '2026-12-20T00:00:00.000Z' }),
    cardItem('long-gone', { removedAt: '2026-11-01T00:00:00.000Z' }),
  ]);
  list.skillTexts.text = {
    active: [],
    leader: null,
    passive: [],
    special: [],
    ...{ changed: true },
  };
  assert.deepEqual(cardChanges(list, previous), {
    added: ['new', 'back'],
    changed: ['stats', 'text'],
    removed: ['gone'],
  });
});

test('a list read back from storage has no changes', () => {
  const list = cardList([cardItem('a'), cardItem('b')]);
  list.skillTexts.a = {
    active: [{ level: 1, text: text('スコア', 'Score') }],
    leader: null,
    passive: [],
    special: [],
  } as unknown as (typeof list.skillTexts)[string];
  // Stored files have their keys sorted, the built list does not.
  const stored = JSON.parse(stableJson(list)) as typeof list;
  assert.notEqual(JSON.stringify(stored), JSON.stringify(list));
  assert.deepEqual(cardChanges(list, stored), {
    added: [],
    changed: [],
    removed: [],
  });
});
