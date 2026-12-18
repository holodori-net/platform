import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

const repo = new URL('../../../', import.meta.url).pathname;
const roots = ['apps/web/app', 'packages/ui/styles'];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(?:css|vue)$/.test(entry.name) ? [path] : [];
  });
}

/** The CSS of a file: a stylesheet whole, a component's style blocks. */
function styles(path: string): string {
  const text = readFileSync(path, 'utf8');
  if (path.endsWith('.css')) return text;
  return [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((match) => match[1])
    .join('\n');
}

/** Each `:hover` selector that is not inside `@media (hover: hover)`. */
function ungated(css: string): string[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: string[] = [];
  const stack: boolean[] = [];
  let start = 0;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (char === ';') start = index + 1;
    else if (char === '}') {
      stack.pop();
      start = index + 1;
    } else if (char === '{') {
      const prelude = source.slice(start, index).trim();
      const gate = /^@media\b.*\bhover:\s*hover\b/.test(prelude);
      if (prelude.includes(':hover') && !stack.includes(true))
        found.push(prelude.replace(/\s+/g, ' '));
      stack.push(gate);
      start = index + 1;
    }
  }
  return found;
}

// A phone reports a touch as hovering where the finger lands, so a
// touch scroll lit up rows and buttons it passed over. Hover styles
// apply only where the primary pointer can hover.
test('every :hover style sits inside @media (hover: hover)', () => {
  const problems = roots
    .flatMap((root) => files(join(repo, root)))
    .flatMap((path) =>
      ungated(styles(path)).map(
        (selector) => `${relative(repo, path)}: ${selector}`,
      ),
    );
  assert.deepEqual(problems, []);
});

test('the check finds an ungated :hover', () => {
  assert.deepEqual(ungated('.a:hover { color: red; }'), ['.a:hover']);
  assert.deepEqual(
    ungated('@media (hover: hover) { .a:hover, .b { color: red; } }'),
    [],
  );
  assert.deepEqual(
    ungated('@media (max-width: 640px) { .a:hover { color: red; } }'),
    ['.a:hover'],
  );
});
