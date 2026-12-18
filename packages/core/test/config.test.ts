import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';

import { loadConfig } from '../src/config.ts';

const schema = z.object({
  NAME: z.string(),
  PORT: z.coerce.number().int().default(3000),
});

test('loadConfig parses and applies defaults', () => {
  assert.deepEqual(loadConfig(schema, { NAME: 'x' }), {
    NAME: 'x',
    PORT: 3000,
  });
});

test('loadConfig reports every invalid field', () => {
  assert.throws(
    () => loadConfig(schema, { PORT: 'x' }),
    /NAME.*PORT|PORT.*NAME/,
  );
});
