import { ogFontFamilies } from '@holodori/og/fonts';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { fontFile } from '../src/fonts.ts';

test('the image build downloads every font the images are drawn with', async () => {
  const script = await readFile(
    new URL('../scripts/fonts.mjs', import.meta.url),
    'utf8',
  );
  for (const name of Object.values(ogFontFamilies))
    for (const weight of [400, 700] as const)
      assert.ok(
        script.includes(`'${fontFile({ name, style: 'normal', weight })}'`),
        `${name} ${weight}`,
      );
});
