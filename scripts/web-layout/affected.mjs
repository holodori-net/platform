// Which layout states a change can affect, so a pull request renders only
// those (`run.mjs --changed`). Anything this cannot narrow down safely
// (styles, layouts, plugins, the server, shared packages, the run itself)
// selects everything.
//
// A changed component, composable or util is followed to the files that use
// it (by its auto-imported name) until pages are reached; a state is picked
// when a path it visited on the last full run (`routes.json`, by scenario)
// belongs to one of those pages. A changed design file picks the states
// compared against it.

import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

/** Prefixes whose files never change what the layout run renders. */
const unrelated = [/^apps\/web\/test\//, /\.md$/];
/** Prefixes that can change the rendered site or the run. */
const related = [
  /^apps\/web\//,
  /^packages\/(core|game-data|ui)\//,
  /^scripts\/web-layout\//,
  /^docs\/design\//,
  /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.nvmrc)$/,
];
/** App folders whose files are followed to the pages that use them. */
const traced = /^(components|composables|utils|pages)\//;

/**
 * The route a page file serves, as a pattern over URL paths.
 * @param {string} file e.g. `pages/[site]/[game]/cards/[id].vue`
 */
export function pageRoute(file) {
  const parts = file
    .replace(/^pages\//, '')
    .replace(/\.vue$/, '')
    .split('/')
    .filter((part) => part !== 'index');
  const pattern = parts
    .map((part) => (/^\[.+\]$/.test(part) ? '[^/]+' : part))
    .join('/');
  return new RegExp(`^/${pattern}/?$`);
}

/**
 * The names a file is used by elsewhere: a component's own name (also in
 * kebab case), else what a composable or util exports.
 * @param {string} file relative to the app folder
 * @param {string} text
 */
export function symbolsOf(file, text) {
  if (file.startsWith('components/')) {
    const name = /** @type {string} */ (file.split('/').pop()).replace(
      /\.vue$/,
      '',
    );
    return [name, name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()];
  }
  return [
    ...text.matchAll(
      /export\s+(?:async\s+)?(?:function\*?|const|let|class|type|interface)\s+(\w+)/g,
    ),
  ].map((match) => /** @type {string} */ (match[1]));
}

/**
 * @param {string} name
 */
const usePattern = (name) =>
  new RegExp(`(^|[^\\w-])${name.replace(/[$]/g, '\\$&')}($|[^\\w-])`);

/**
 * The pages a set of app files reaches through the files that use them, or
 * null when one of them reaches something every page shares (the layout,
 * app.vue, a plugin or middleware) or cannot be followed.
 * @param {Map<string, string>} sources app files by path, with their text
 * @param {string[]} changed app files, relative to the app folder
 */
export function reachedPages(sources, changed) {
  const seen = new Set(changed);
  const queue = [...changed];
  /** @type {Set<string>} */
  const pages = new Set();
  while (queue.length) {
    const file = /** @type {string} */ (queue.shift());
    if (file.startsWith('pages/')) {
      pages.add(file);
      // A page with pages inside it shows around every one of them.
      const inside = file.replace(/\.vue$/, '/');
      for (const other of sources.keys())
        if (other.startsWith(inside)) pages.add(other);
      continue;
    }
    if (!traced.test(file)) return null;
    const text = sources.get(file);
    if (text === undefined) return null;
    const names = symbolsOf(file, text);
    if (!names.length) return null;
    const patterns = names.map(usePattern);
    for (const [other, otherText] of sources) {
      if (seen.has(other)) continue;
      if (!patterns.some((pattern) => pattern.test(otherText))) continue;
      seen.add(other);
      queue.push(other);
    }
  }
  return pages;
}

/**
 * Every source file of the app folder, by path relative to it.
 * @param {string} appDir
 */
export async function readSources(appDir) {
  /** @type {Map<string, string>} */
  const sources = new Map();
  for (const entry of await readdir(appDir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !/\.(vue|ts|mjs|js)$/.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    sources.set(relative(appDir, path), await readFile(path, 'utf8'));
  }
  return sources;
}

/**
 * The scenarios a change can affect, or null for all of them.
 * @param {{
 *   changed: string[],
 *   sources: Map<string, string>,
 *   routes: Record<string, string[]> | null,
 *   scenarios: { name: string, design?: string, phoneDesign?: string }[],
 * }} input `changed` holds paths relative to the repository root;
 *   `routes` the paths each scenario visited on the last full run.
 */
export function affectedScenarios({ changed, routes, scenarios, sources }) {
  /** @type {string[]} */
  const appFiles = [];
  /** @type {Set<string>} */
  const designs = new Set();
  for (const file of changed) {
    if (unrelated.some((pattern) => pattern.test(file))) continue;
    if (!related.some((pattern) => pattern.test(file))) continue;
    const design = /^docs\/design\/(\w+)\.dc\.html$/.exec(file);
    if (design) {
      designs.add(/** @type {string} */ (design[1]));
      continue;
    }
    const app = /^apps\/web\/app\/(.+)$/.exec(file);
    if (app && traced.test(/** @type {string} */ (app[1]))) {
      appFiles.push(/** @type {string} */ (app[1]));
      continue;
    }
    return null;
  }
  const pages = appFiles.length ? reachedPages(sources, appFiles) : new Set();
  if (!pages) return null;
  if (pages.size && !routes) return null;
  const patterns = [...pages].map(pageRoute);
  return new Set(
    scenarios
      .filter(
        (scenario) =>
          designs.has(scenario.design ?? '') ||
          designs.has(scenario.phoneDesign ?? '') ||
          (patterns.length &&
            // A scenario the last full run did not have is new: it runs.
            (!routes?.[scenario.name] ||
              routes[scenario.name]?.some((path) =>
                patterns.some((pattern) => pattern.test(path)),
              ))),
      )
      .map((scenario) => scenario.name),
  );
}
