import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stableJson } from '../src/json.ts';

test('stableJson sorts keys at every level and keeps array order', () => {
  assert.equal(
    stableJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } }),
    '{\n  "a": {\n    "c": null,\n    "d": [\n      3,\n      {\n        "y": 2,\n        "z": 1\n      }\n    ]\n  },\n  "b": 1\n}\n',
  );
});
