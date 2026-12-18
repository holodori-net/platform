// Joins the output of a layout run split with `--shard` into one directory
// with a single review page, as one unsplit run would have written it:
//
//   node scripts/web-layout/merge.mjs <out> <shard dir>...
//
// Needs no dependencies, so CI runs it without installing the workspace.

import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { reviewPage } from './review.mjs';

const [out, ...dirs] = process.argv.slice(2);
if (!out || !dirs.length) {
  console.error('usage: merge.mjs <out> <shard dir>...');
  process.exit(2);
}

/** @param {string} path */
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));

await mkdir(out, { recursive: true });
/** @type {import('./review.mjs').Pair[]} */
const pairs = [];
/** @type {Record<string, string[]>} */
const report = {};
/** @type {Record<string, string[]>} */
const todo = {};
/** @type {Record<string, string[]>} */
const routes = {};
for (const dir of dirs) {
  pairs.push(...(await json(join(dir, 'pairs.json'))));
  Object.assign(report, await json(join(dir, 'report.json')));
  Object.assign(todo, await json(join(dir, 'todo.json')));
  for (const [name, paths] of Object.entries(
    /** @type {Record<string, string[]>} */ (
      await json(join(dir, 'routes.json'))
    ),
  ))
    routes[name] = [...new Set([...(routes[name] ?? []), ...paths])];
  await cp(dir, out, {
    filter: (src) => src === dir || src.endsWith('.png'),
    recursive: true,
  });
}
pairs.sort((a, b) => a.index - b.index);
/** @param {Record<string, string[]>} record */
const ordered = (record) =>
  Object.fromEntries(
    pairs
      .filter(({ key }) => key in record)
      .map(({ key }) => [key, record[key]]),
  );

await writeFile(
  join(out, 'routes.json'),
  `${JSON.stringify(routes, null, 2)}\n`,
);
await writeFile(join(out, 'pairs.json'), `${JSON.stringify(pairs, null, 2)}\n`);
await writeFile(
  join(out, 'report.json'),
  `${JSON.stringify(ordered(report), null, 2)}\n`,
);
await writeFile(
  join(out, 'todo.json'),
  `${JSON.stringify(ordered(todo), null, 2)}\n`,
);
await writeFile(join(out, 'index.html'), reviewPage({ pairs, report, todo }));
const failed = Object.values(report).filter((p) => p.length).length;
console.log(
  `${pairs.length} screenshots from ${dirs.length} shards in ${out}; ${failed} with problems`,
);
