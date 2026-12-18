import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  dateOptions,
  dateTimeOptions,
  formatDate,
  formatDateTime,
  formatMonthDay,
  timeLocale,
} from '../src/date-format.ts';

const at = '2026-12-05T09:21:00.000Z';

test('times are written yyyy/MM/dd HH:mm in the given zone', () => {
  assert.equal(formatDateTime(at, 'Asia/Taipei'), '2026/12/05 17:21');
  assert.equal(formatDateTime(at, 'America/New_York'), '2026/12/05 04:21');
  // Midnight is 00, never 24.
  assert.equal(
    formatDateTime('2026-01-04T16:05:00.000Z', 'Asia/Taipei'),
    '2026/01/05 00:05',
  );
});

test('days are written yyyy/MM/dd in the given zone', () => {
  assert.equal(formatDate(at, 'Asia/Taipei'), '2026/12/05');
  assert.equal(formatDate('2026-01-04T16:05:00.000Z', 'UTC'), '2026/01/04');
});

test('the <NuxtTime> options give the same form as the formatter', () => {
  for (const timeZone of [
    'Asia/Taipei',
    'Asia/Tokyo',
    'UTC',
    'America/Los_Angeles',
  ])
    for (const value of [
      at,
      '2026-01-04T16:05:00.000Z',
      '2027-07-31T23:59:00Z',
    ]) {
      assert.equal(
        new Intl.DateTimeFormat(timeLocale, {
          ...dateTimeOptions,
          timeZone,
        }).format(new Date(value)),
        formatDateTime(value, timeZone),
      );
      assert.equal(
        new Intl.DateTimeFormat(timeLocale, {
          ...dateOptions,
          timeZone,
        }).format(new Date(value)),
        formatDate(value, timeZone),
      );
    }
});

test('birthdays are written MM/dd', () => {
  assert.equal(formatMonthDay(1, 12), '01/12');
  assert.equal(formatMonthDay(10, 1), '10/01');
});
