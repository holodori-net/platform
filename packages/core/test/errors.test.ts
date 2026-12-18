import assert from 'node:assert/strict';
import { test } from 'node:test';

import { errorRecord } from '../src/errors.ts';

test('errorRecord keeps the cause chain and handles non-errors', () => {
  const record = errorRecord(
    new TypeError('outer', { cause: new Error('inner') }),
  );
  assert.equal(record.name, 'TypeError');
  assert.equal(record.cause?.message, 'inner');
  assert.ok(record.stack?.includes('outer'));
  assert.deepEqual(errorRecord('plain'), { message: 'plain', name: 'Error' });
});
