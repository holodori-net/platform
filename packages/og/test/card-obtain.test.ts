import assert from 'node:assert/strict';
import { test } from 'node:test';

import { obtainRows } from '../src/card-obtain.ts';

const now = Date.parse('2026-12-14T00:00:00.000Z');
const gacha = {
  endAt: '2026-12-06T01:59:59.000Z',
  id: 'gacha-a',
  name: '首次10連抽免費！\n舞動之心聖誕時光轉蛋',
  pickup: true,
  startAt: '2026-11-26T02:00:00.000Z',
};

test('obtainRows joins the lines of a name and marks a past end', () => {
  const [row] = obtainRows([gacha], now);
  assert.equal(row?.name, '首次10連抽免費！ 舞動之心聖誕時光轉蛋');
  assert.equal(row?.state, 'ended');
  assert.equal(row?.pickup, true);
});

test('obtainRows leaves a running gacha without a state', () => {
  const rows = obtainRows(
    [
      { ...gacha, endAt: '2027-01-06T01:59:59.000Z' },
      { ...gacha, endAt: null },
    ],
    now,
  );
  assert.deepEqual(
    rows.map((row) => row.state),
    ['open', 'open'],
  );
});

test('obtainRows calls a gacha without dates permanent', () => {
  const [row] = obtainRows([{ ...gacha, endAt: null, startAt: null }], now);
  assert.equal(row?.state, 'permanent');
});
