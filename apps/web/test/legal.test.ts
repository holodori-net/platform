import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { LegalBlock, LegalText } from '../app/utils/legal.ts';

import { privacyPolicy } from '../app/utils/legal-privacy.ts';
import { termsOfService } from '../app/utils/legal-terms.ts';
import { legalLocale } from '../app/utils/legal.ts';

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
  test(`${name} has the same clauses in both languages`, () => {
    const { en, 'zh-TW': zh } = document.texts;
    assert.deepEqual(shape(en), shape(zh));
    assert.equal(new Set(zh.sections.map(({ id }) => id)).size, 8);
    en.sections.forEach(({ title }, index) =>
      assert.ok(title.startsWith(`${index + 1}. `), title),
    );
    zh.sections.forEach(({ title }, index) =>
      assert.ok(title.startsWith(`${'一二三四五六七八'[index]}、`), title),
    );
    assert.match(document.updated, /^\d{4}\/\d{2}\/\d{2}$/);
  });
}

test('the Japanese site reads the English version', () => {
  assert.equal(legalLocale('ja'), 'en');
  assert.equal(legalLocale('en'), 'en');
  assert.equal(legalLocale('zh-TW'), 'zh-TW');
});
