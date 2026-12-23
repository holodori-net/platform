import assert from 'node:assert/strict';
import { test } from 'node:test';

import { affectedScenarios, pageRoute, reachedPages } from './affected.mjs';

const sources = new Map([
  ['app.vue', '<NuxtLayout><NuxtPage /></NuxtLayout>'],
  ['layouts/default.vue', '<SiteHeader /><slot />'],
  ['components/SiteHeader.vue', '<header />'],
  ['components/CardTile.vue', '<article>{{ formatStat(1) }}</article>'],
  ['components/CardRow.vue', '<CardTile v-for="c in cards" />'],
  ['utils/stats.ts', 'export function formatStat(n: number) {}'],
  ['utils/orphan.ts', 'const x = 1;'],
  ['pages/[site]/[game]/index.vue', '<CardRow />'],
  ['pages/[site]/[game]/cards/index.vue', '<CardTile />'],
  ['pages/[site]/[game]/about.vue', '<main />'],
  ['pages/[site]/[game]/members/[id].vue', '<NuxtPage />'],
  ['pages/[site]/[game]/members/[id]/voices.vue', '<ul />'],
]);

const scenarios = [
  { name: 'home', design: 'P1Home' },
  { name: 'cards', design: 'P1Cards' },
  { name: 'about', design: 'P1About' },
  { name: 'loading-cards', design: 'P1LoadingCards' },
];
const routes = {
  about: ['/zh-TW/cht/about'],
  cards: ['/zh-TW/cht/cards'],
  home: ['/zh-TW/cht'],
  'loading-cards': ['/zh-TW/cht/about', '/zh-TW/cht/cards'],
};

/** @param {string[]} changed */
const affected = (changed, given = routes) => {
  const names = affectedScenarios({
    changed,
    routes: given,
    scenarios,
    sources,
  });
  return names && [...names].sort();
};

test('page routes match the paths they serve', () => {
  assert.ok(
    pageRoute('pages/[site]/[game]/cards/[id].vue').test('/a/b/cards/c'),
  );
  assert.ok(pageRoute('pages/[site]/[game]/index.vue').test('/zh-TW/cht'));
  assert.ok(
    !pageRoute('pages/[site]/[game]/index.vue').test('/zh-TW/cht/cards'),
  );
  assert.ok(pageRoute('pages/index.vue').test('/'));
});

test('a page with pages inside it reaches those too', () => {
  assert.deepEqual(
    [
      ...(reachedPages(sources, ['pages/[site]/[game]/members/[id].vue']) ??
        []),
    ].sort(),
    [
      'pages/[site]/[game]/members/[id].vue',
      'pages/[site]/[game]/members/[id]/voices.vue',
    ],
  );
});

test('a util is followed through components to the pages using it', () => {
  assert.deepEqual(
    [...(reachedPages(sources, ['utils/stats.ts']) ?? [])].sort(),
    ['pages/[site]/[game]/cards/index.vue', 'pages/[site]/[game]/index.vue'],
  );
});

test('a change to a page picks the states that visit it', () => {
  assert.deepEqual(
    affected(['apps/web/app/pages/[site]/[game]/cards/index.vue']),
    ['cards', 'loading-cards'],
  );
  assert.deepEqual(affected(['apps/web/app/components/CardTile.vue']), [
    'cards',
    'home',
    'loading-cards',
  ]);
});

test('a design file picks the states compared against it', () => {
  assert.deepEqual(affected(['docs/design/P1About.dc.html']), ['about']);
});

test('files outside the site pick nothing', () => {
  assert.deepEqual(
    affected([
      'packages/assets/src/x.ts',
      'apps/web/test/x.test.ts',
      'README.md',
    ]),
    [],
  );
});

test('anything shared or unfollowable runs everything', () => {
  assert.equal(affected(['apps/web/app/components/SiteHeader.vue']), null);
  assert.equal(affected(['apps/web/app/assets/site.css']), null);
  assert.equal(affected(['apps/web/app/utils/orphan.ts']), null);
  assert.equal(affected(['apps/web/app/utils/gone.ts']), null);
  assert.equal(affected(['packages/ui/tokens.css']), null);
  assert.equal(affected(['scripts/web-layout/run.mjs']), null);
  assert.equal(affected(['pnpm-lock.yaml']), null);
});

test('without the routes of a full run, a page change runs everything', () => {
  assert.equal(
    affected(['apps/web/app/pages/[site]/[game]/about.vue'], null),
    null,
  );
  assert.deepEqual(affected(['docs/design/P1About.dc.html'], null), ['about']);
});

test('a scenario the last full run did not have runs on any page change', () => {
  const { home, ...older } = routes;
  void home;
  assert.deepEqual(
    affected(['apps/web/app/pages/[site]/[game]/about.vue'], older),
    ['about', 'home', 'loading-cards'],
  );
});
