import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { LegalBlock, LegalText } from '../app/utils/legal.ts';

import { privacyPolicy } from '../app/utils/legal-privacy.ts';
import { termsOfService } from '../app/utils/legal-terms.ts';

/** What must match between the languages: clauses, blocks and links. */
const shape = ({ sections }: LegalText) =>
  sections.map(({ blocks, id }) => ({
    blocks: blocks.map((block: LegalBlock) =>
      'list' in block ? block.list.length : 'paragraph',
    ),
    id,
    links: blocks
      .flatMap((block) => ('list' in block ? block.list.flat() : block))
      .flatMap((run) =>
        typeof run === 'object' && 'href' in run ? [run.href] : [],
      ),
  }));

for (const [name, document] of Object.entries({
  privacyPolicy,
  termsOfService,
})) {
  test(`${name} has the same clauses in every language`, () => {
    const { en, ja, 'zh-TW': zh } = document.texts;
    assert.deepEqual(shape(en), shape(zh));
    assert.deepEqual(shape(ja), shape(zh));
    assert.equal(new Set(zh.sections.map(({ id }) => id)).size, 8);
    en.sections.forEach(({ title }, index) =>
      assert.ok(title.startsWith(`${index + 1}. `), title),
    );
    ja.sections.forEach(({ title }, index) =>
      assert.ok(title.startsWith(`第${index + 1}条（`), title),
    );
    zh.sections.forEach(({ title }, index) =>
      assert.ok(title.startsWith(`${'一二三四五六七八'[index]}、`), title),
    );
    assert.match(document.updated, /^\d{4}\/\d{2}\/\d{2}$/);
  });
}
