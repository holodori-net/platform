// Renders the website's pages and interactive states with Playwright at
// phone, tablet, desktop and wide widths, checks layout rules
// (`checks.mjs`) and a few behaviours, and saves a screenshot of every
// state next to the matching design file, for review.
//
//   corepack pnpm --filter @holodori/web build
//   corepack pnpm layout [--out <dir>] [--only <scenario>,...] [--width <px>]
//     [--site <url>] [--jobs <n>] [--shard <i>/<n>]
//     [--changed <file> [--routes <routes.json>]] [--plan]
//
// The site runs from `apps/web/.output` against a local fake API that serves
// `fixtures/` (24 cards per game locale, captured from the live API), so runs
// are repeatable and need no network apart from web fonts. The server's and
// the pages' clocks start at `now` below, whatever the date of the run. Requests to any
// other host (the asset CDN, the real API) are blocked; asset images are
// replaced by placeholder pictures of the same shape (card art, avatars).
//
// The P1 designs are desktop layouts: they are rendered at 1280 and 1600px
// only, with their numbered spec annotations hidden. Narrower widths have no
// design reference apart from the phone conventions of Mobile.dc.html, and
// index.html in the output says so instead of pairing them with a squeezed
// desktop design.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { accountScenarios, mockAccount } from './accounts.mjs';
import { affectedScenarios, readSources } from './affected.mjs';
import { layoutProblems } from './checks.mjs';
import { designMinWidth, reviewPage } from './review.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const fixtures = fileURLToPath(new URL('fixtures/', import.meta.url));
const designDir = join(root, 'docs/design');
const allWidths = [390, 768, 1280, 1600];
/**
 * The time the local site and its pages run at: noon in Japan on a day with
 * nine fixture birthdays within a month, the first that same day, so the home
 * page's row of birthdays is longer than a phone is wide and wraps on wider
 * screens.
 */
const now = new Date('2027-02-01T03:00:00Z');
/** Card columns per width, as in P1Cards (4 at desktop widths). */
const expectedColumns = { 1280: 4, 1440: 4, 1600: 4, 390: 1, 768: 2 };

// Placeholder pictures for asset images: a landscape for card art, a head
// and shoulders for member icons, so image layout can be judged.
const placeholderArt = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7c6d0"/><stop offset="1" stop-color="#b9c7f5"/></linearGradient></defs><rect width="160" height="90" fill="url(#g)"/><circle cx="124" cy="24" r="10" fill="#fff8" /><path d="M0 90 50 40l30 28 22-18 58 40z" fill="#fff6"/><circle cx="70" cy="38" r="14" fill="#fffa"/><path d="M48 90c2-22 12-34 22-34s20 12 22 34z" fill="#fffa"/></svg>`;
const placeholderAvatar = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#c9b8e8"/><circle cx="32" cy="26" r="13" fill="#fff"/><path d="M8 64c2-16 12-24 24-24s22 8 24 24z" fill="#fff"/></svg>`;

/**
 * The game images the card page design keeps beside it, by what marks their
 * address on the asset host. The detail scenarios get these instead of
 * placeholders: the card face is masks, frames and icons, which only read as
 * a card when they are the real pictures.
 */
const detailAssets = join(designDir, 'assets/detail');
/** The stored path of the rarity star animation, as `/meta` names it. */
const rarityAnimation = new RegExp(
  JSON.parse(
    readFileSync(join(fixtures, 'meta.json'), 'utf8'),
  ).rarityAnimation.replaceAll('.', '\\.'),
);
/** @type {[RegExp, (match: RegExpExecArray) => string][]} */
const detailArtwork = [
  [/img_card_full_([\w-]+?)(?:\.thumb-[\w-]+)?\.webp$/, (m) => `card_${m[1]}`],
  [/img_chr_key_(chain|wiring)_(\w+)\.webp$/, (m) => `chr_key_${m[1]}_${m[2]}`],
  [
    /img_chr_motif_icon_default_main_(\w+)\.webp$/,
    (m) => `chr_motif_icon_${m[1]}`,
  ],
  [/img_chr_motif_main_(\w+)\.webp$/, (m) => `chr_motif_main_${m[1]}`],
  [/img_cos_2d_thumb_([\w-]+)\.webp$/, (m) => `cos_${m[1]}`],
  [/img_skill_icon_(\w+)\.webp$/, (m) => `skill_icon_${m[1]}`],
  [rarityAnimation, () => '../rare_star'],
  ...Object.entries({
    '61f78acdca1e547f': 'frame_outline',
    bfa641a9f542ee53: 'frame_base',
    '8e537f8cee89f4ad': 'group_base',
    c1fa35009b3410cc: 'group_outline',
    '72476779c471f442': 'ring_mask',
    '656a840a89803899': 'skill_act_base',
    e03552391badac2b: 'skill_act_label',
    '8f9b8f600f9c19f8': 'skill_pas_base',
    d0042d8ad39a7e1f: 'skill_pas_label',
    '35a0f572b53c92b3': 'skill_sp_base',
    fe51710636e5b053: 'skill_sp_label',
    b0e3b14d03ac6a00: 'title_base',
    '3c85dcf434cad0b2': 'title_glitter',
    c7267769dac529e3: 'title_glow',
    a4ea5e64632f0975: 'title_outline',
    '25e6af2b9e0102f9': 'title_wave',
  }).map(
    ([hash, name]) =>
      /** @type {[RegExp, () => string]} */ ([
        new RegExp(`/images/${hash}`),
        () => name,
      ]),
  ),
];
/**
 * The design's copy of a game image, or null when it keeps none.
 * @param {string} url
 */
function detailArtworkFor(url) {
  for (const [pattern, name] of detailArtwork) {
    const match = pattern.exec(url);
    if (!match) continue;
    const file = join(detailAssets, `${name(match)}.webp`);
    return existsSync(file) ? readFileSync(file) : null;
  }
  return null;
}
/**
 * The members' charms, as the designs keep them, by the address the fixtures
 * give them: the home page's introduction draws six of them, and a landscape
 * says nothing about how they sit around the words.
 * @type {Map<string, string>}
 */
const charms = new Map(
  JSON.parse(
    readFileSync(join(fixtures, 'members-cht.json'), 'utf8'),
  ).members.flatMap((/** @type {any} */ member) =>
    member.images?.motif
      ? [
          [
            member.images.motif,
            join(designDir, `assets/motif/motif_${member.assetId}.webp`),
          ],
        ]
      : [],
  ),
);
/** @param {string} url */
function charmFor(url) {
  const file = charms.get(new URL(url).pathname.slice(1));
  return file && existsSync(file) ? readFileSync(file) : null;
}
/** @param {string} url */
const placeholderFor = (url) =>
  url.includes('chr_icon') ? placeholderAvatar : placeholderArt;

// Hides the designs' spec annotations (numbered pins) and, unless the state
// is the open panel itself, the display-settings popover P1Cards draws open,
// so the design shows the plain page.
const pinCss = '[data-spec-pin]{display:none!important}';
const panelCss =
  'section[role="dialog"][aria-label="顯示設定"]{display:none!important}';

const { values: args } = parseArgs({
  options: {
    // Run against a deployed site (e.g. https://next.holodori.net) instead of
    // the local build and fake API, for before and after-deploy screenshots.
    site: { type: 'string' },
    // How many states render at once, each in its own browser context.
    jobs: { default: String(availableParallelism()), type: 'string' },
    // Comma-separated scenario names.
    only: { type: 'string' },
    // A file of changed paths (one per line, from the repository root): only
    // the states they can affect run (see `affected.mjs`), judged by the
    // paths each scenario visited on a full run (`--routes`, its
    // routes.json). Without routes, a change to a page runs everything.
    changed: { type: 'string' },
    routes: { type: 'string' },
    // Print what would run, as JSON, and exit.
    plan: { type: 'boolean' },
    // `<i>/<n>`: render every n-th state only, starting at the i-th, so CI
    // can split the run over n machines (`merge.mjs` joins their output).
    shard: { type: 'string' },
    out: { default: join(root, 'web-layout-out'), type: 'string' },
    width: { type: 'string' },
  },
});

/**
 * @typedef {import('playwright').Page} Page
 * @typedef {{
 *   name: string,
 *   path: string,
 *   account?: import('./accounts.mjs').AccountMock,
 *   design?: string,
 *   phoneDesign?: string,
 *   designPanel?: boolean,
 *   worker?: boolean,
 *   widths?: number[],
 *   scheme?: 'dark',
 *   rules?: 'all' | 'overflow',
 *   expect?: { selector: string, what: string, pending?: string }[],
 *   act?: (page: Page) => Promise<void>,
 * }} Scenario
 */

/** A member name every fixture card list contains, to search for. */
const fixtureMember = /** @type {{ cards: { characterName: string }[] }} */ (
  JSON.parse(await readFile(join(fixtures, 'cards-cht.json'), 'utf8'))
).cards[0]?.characterName;

/** Five five-star cards of the fixture list, for the compare page. */
const compareIds = /** @type {{ cards: { id: string, rarity: number }[] }} */ (
  JSON.parse(await readFile(join(fixtures, 'cards-cht.json'), 'utf8'))
).cards
  .filter((card) => card.rarity === 5)
  .slice(0, 5)
  .map((card) => card.id);
const comparePath = `/zh-TW/cht/cards/compare?ids=${compareIds.join(',')}`;
/**
 * A silent WAV file of so many seconds (8 kHz, 8 bit), for the audio a
 * scenario plays.
 * @param {number} seconds
 */
function silence(seconds) {
  const size = seconds * 8000;
  const wav = Buffer.alloc(44 + size, 128);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + size, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(size, 40);
  return wav;
}

/**
 * Answers every audio file with silence.
 * @param {Page} page
 * @param {number} seconds
 */
const playSilence = (page, seconds) =>
  page.route(/\.(flac|m4a)$/, (route) =>
    route.fulfill({
      body: silence(seconds),
      contentType: 'audio/wav',
      headers: { 'Access-Control-Allow-Origin': '*' },
    }),
  );

/** The growth of those cards, which the compare page reads from card details. */
const compareGrowth = /** @type {Record<string, unknown>} */ (
  JSON.parse(await readFile(join(fixtures, 'growth-cht.json'), 'utf8'))
);

/** The card `card-cht.json` holds, and the same card as a removed one. */
const fixtureCard = 'card-00015-5-uniq-0120-00';
const removedCard = 'card-removed';
/** The member `members-cht.json` gives official colors and a theme. */
const fixtureMemberId = 'chr-00017';
/** A name of that member in another language, to search the themes for. */
const fixtureMemberAlias = 'Korone';

/** The request for the search text, made on the first use of the search box. */
const searchTextRequest = /fields=searchText/;

/** @param {Page} page */
const count = async (page) =>
  Number(await page.locator('.list-count b').innerText());

/**
 * @param {Page} page
 * @param {string} text
 */
async function typeSearch(page, text) {
  const before = await count(page);
  await page.locator('#card-search').fill(text);
  // The list filters 150 ms after typing stops, once the search text loaded.
  await page.waitForFunction(
    (n) => {
      const b = document.querySelector('.list-count b');
      return !b || Number(b.textContent) !== n;
    },
    before,
    { timeout: 5000 },
  );
}

/**
 * @param {number} index
 * @returns {(page: Page) => Promise<void>}
 */
const openFilter = (index) => async (page) => {
  const chip = page.locator('.list-filters .filter-chip').nth(index);
  await chip.click();
  const option = page.locator('.filter-popover .filter-option').first();
  await option.click();
};

/**
 * Opens a path in the page's router, as a link does: the page loads its data
 * in the browser instead of the server rendering it.
 * @param {Page} page
 * @param {string} target
 */
async function clientGo(page, target) {
  await page.evaluate(async (to) => {
    const root = /** @type {any} */ (document.querySelector('#__nuxt'));
    await root.__vue_app__.config.globalProperties.$router.push(to);
  }, target);
}

/**
 * Holds every API request until the returned function lets them through.
 * @param {Page} page
 */
async function holdApi(page) {
  /** @type {import('playwright').Route[]} */
  const held = [];
  const api = /\/api\/v1\//;
  await page.route(api, (route) => {
    held.push(route);
  });
  return async () => {
    await page.unroute(api);
    await Promise.all(held.map((route) => route.fallback()));
  };
}

/** The pages that wait for their data, with what must not move once it came. */
const loadingPages = [
  {
    design: 'P2LoadingHome',
    name: 'home',
    phoneDesign: 'P2LoadingHomePhone',
    // The tiles' art and rows are fixed; their height follows the names, so
    // the new songs below them may move by a line's rounding.
    slack: 4,
    still: [
      '.home-row__cards > .card-tile',
      '.card-tile__art',
      '.home-songs__row > :first-child',
    ],
    target: '/zh-TW/cht',
  },
  {
    design: 'P1LoadingCards',
    name: 'cards',
    still: ['.list-filters', '.card-grid > .card-tile', '.card-tile__art'],
    target: '/zh-TW/cht/cards',
  },
  {
    design: 'P1LoadingDetail',
    name: 'detail',
    // The skeleton's title plate holds a one-line name; a longer one takes
    // a second line on phones.
    slack: 16,
    still: [
      '.card-detail__top',
      '.card-detail__side',
      // The blocks below the controls: the stats and the skills.
      '.card-growth__stats',
      '.card-growth__total',
      '.card-detail__side > :nth-child(3)',
    ],
    target: `/zh-TW/cht/cards/${fixtureCard}`,
  },
  {
    design: 'P1LoadingMembers',
    name: 'members',
    still: [
      '.members-group',
      '.members-group__link',
      '.members-group + .members-group',
    ],
    target: '/zh-TW/cht/members',
  },
  {
    // The theme banner above and the colors beside the cards come with the
    // data (P1LoadingMember), so the hero is the measure.
    anchor: '.member-hero',
    design: 'P1LoadingMember',
    name: 'member',
    still: ['.member-hero__body > :first-child', '.member-hero__text'],
    target: `/zh-TW/cht/members/${fixtureMemberId}`,
  },
  {
    design: 'P1LoadingCompare',
    name: 'compare',
    // The heads hold a one-line card name; a longer one takes a second.
    slack: 24,
    still: [
      '.compare-table',
      '.compare-card',
      // The rows below the cards' heads, and the skills below the stats.
      '.compare-row:nth-child(2)',
      '.compare-row:nth-child(6)',
    ],
    target: comparePath,
  },
  {
    design: 'P2LoadingSearch',
    name: 'search',
    still: [
      '.search-page__section',
      '.search-member',
      '.search-page__section + .search-page__section',
    ],
    target: `/zh-TW/cht/search?q=${fixtureMemberAlias}`,
  },
];

/**
 * The first element of each selector, where it lies on the page, or from
 * the top of `anchor`.
 * @param {Page} page
 * @param {string[]} selectors
 * @param {string} [anchor]
 */
const boxes = (page, selectors, anchor) =>
  page.evaluate(([list, from]) => {
    const origin = from
      ? (document.querySelector(from)?.getBoundingClientRect().top ?? 0)
      : -scrollY;
    return list.map((selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: Math.round(r.left),
        top: Math.round(r.top - origin),
        width: Math.round(r.width),
      };
    });
  }, /** @type {const} */ ([selectors, anchor]));

const legalParts = [
  { selector: '.legal-toc__list a[aria-current]', what: 'current section' },
  { selector: '.site-footer a[href$="/privacy"]', what: 'privacy link' },
  { selector: '.site-footer a[href$="/terms"]', what: 'terms link' },
];
/**
 * Follows entries of the contents, which must then be marked: on wide
 * screens every one, until the wheel moves the mark on; on narrow ones the
 * last, after unfolding the contents, and the last clause must show.
 * @param {import('playwright').Page} page
 */
const openLegalContents = async (page) => {
  if ((page.viewportSize()?.width ?? 0) > 900) {
    const links = page.locator('.legal-toc__list a:visible');
    const marked = page.locator('.legal-toc a[aria-current]');
    for (const link of await links.all()) {
      await link.click();
      await page.waitForTimeout(100);
      const [wanted, got] = [await link.innerText(), await marked.innerText()];
      if (got !== wanted) throw new Error(`"${wanted}" marks "${got}"`);
    }
    await page.mouse.wheel(0, -20000);
    await page.waitForTimeout(300);
    if ((await marked.innerText()) !== (await links.first().innerText()))
      throw new Error('the mark does not follow the wheel');
    await page.mouse.move(0, 0);
    return;
  }
  await page.locator('.legal-toc-fold summary').click();
  await page.locator('.legal-toc-fold a').last().click();
  await page
    .locator('.legal-toc-fold li:last-child a[aria-current]')
    .waitFor({ state: 'attached' });
  if (!(await page.locator('.legal-page section').last().isVisible()))
    throw new Error('the last clause does not show');
  await page.evaluate(() => scrollTo(0, 0));
};

/** @type {Scenario[]} */
const scenarios = [
  {
    design: 'P2Home',
    expect: [
      {
        selector: '.home-hero h1',
        what: 'the introduction',
      },
      { selector: '.home-songs .music-tile', what: 'new songs' },
      {
        selector: '.site-footer a[href$="/privacy"]',
        what: 'the way to the privacy policy',
      },
    ],
    name: 'home',
    path: '/zh-TW/cht',
    phoneDesign: 'P2HomePhone',
  },
  {
    // The introduction (P2Home 1-2, P2HomeHero): the server sends the words
    // without charms; the browser draws six different ones and downloads
    // those its width shows. A change of language keeps them, one that fails
    // to load leaves its place empty, and the band never changes height.
    act: async (page) => {
      const width = page.viewportSize()?.width ?? 0;
      const wanted = width >= 1440 ? 6 : width >= 1024 ? 4 : 5;
      const html = await (await page.request.get(page.url())).text();
      if (!html.includes('id="home-title"'))
        throw new Error('the server does not send the introduction');
      if (/<img[^>]*home-hero__charm/.test(html))
        throw new Error('the server sends charms');
      const drawn = () =>
        page
          .locator('.home-hero__charm')
          .evaluateAll((all) => all.map((img) => img.getAttribute('src')));
      const shown = page.locator('.home-hero__charm[data-loaded]:visible');
      const settle = async (/** @type {number} */ count) => {
        await shown.nth(count - 1).waitFor();
        await page.waitForTimeout(300);
        if ((await shown.count()) !== count)
          throw new Error(`${await shown.count()} charms show, not ${count}`);
      };
      const height = () =>
        page
          .locator('.home-hero')
          .evaluate((el) => el.getBoundingClientRect().height);
      await settle(wanted);
      const first = await drawn();
      if (new Set(first).size !== 6)
        throw new Error(`drew ${new Set(first).size} different charms, not 6`);
      const loaded = await page
        .locator('.home-hero__charm[data-loaded]')
        .count();
      if (loaded !== wanted)
        throw new Error(`${loaded} charms were downloaded, ${wanted} show`);

      await clientGo(page, '/en/cht');
      await page.locator('html[lang="en"]').waitFor({ state: 'attached' });
      await settle(wanted);
      if ((await drawn()).join() !== first.join())
        throw new Error('a change of language draws new charms');
      await clientGo(page, '/zh-TW/cht/about');
      await page.locator('.home-hero').waitFor({ state: 'detached' });
      await clientGo(page, '/zh-TW/cht');
      await settle(wanted);
      if ((await drawn()).join() === first.join())
        throw new Error('coming back to the home page draws the same charms');
      const full = await height();

      let failed = 0;
      await page.route(
        (url) => charms.has(url.pathname.slice(1)),
        (route) => (failed++ === 0 ? route.abort() : route.fallback()),
      );
      await page.reload({ waitUntil: 'networkidle' });
      await settle(wanted - 1);
      if ((await height()) !== full)
        throw new Error('the band changes height without a charm');
    },
    name: 'home-hero',
    path: '/zh-TW/cht',
    widths: [390, 768, 1280, 1600],
  },
  ...['en', 'ja'].map(
    (site) =>
      /** @type {Scenario} */ ({
        // The longer titles (P2HomeHero 4).
        expect: [{ selector: '.home-hero h1', what: 'the introduction' }],
        name: `home-hero-${site}`,
        path: `/${site}/cht`,
        widths: [390, 768, 1280, 1600],
      }),
  ),
  {
    // The home data fails (P2HomeHero 5): the introduction and its charms
    // stay, and a retry brings the rest without drawing new ones.
    act: async (page) => {
      const homeData = /\/api\/v1\/home\?/;
      await intercept(page, homeData, 'abort');
      await clientGo(page, '/zh-TW/cht');
      await page.locator('.error-state h2').waitFor();
      const drawn = () =>
        page
          .locator('.home-hero__charm')
          .evaluateAll((all) => all.map((img) => img.getAttribute('src')));
      await page.locator('.home-hero__charm[data-loaded]').first().waitFor();
      const before = await drawn();
      if (before.length !== 6) throw new Error('the charms do not show');
      await page.unroute(homeData);
      await page.locator('.error-state button').click();
      await page.locator('.home-songs .music-tile').first().waitFor();
      if ((await drawn()).join() !== before.join())
        throw new Error('a retry draws new charms');
      await clientGo(page, '/zh-TW/cht/about');
      await page.locator('.home-hero').waitFor({ state: 'detached' });
    },
    name: 'home-error-retry',
    path: '/zh-TW/cht/about',
    widths: [390, 1280],
  },
  ...['light', 'dark'].map(
    (scheme) =>
      /** @type {Scenario} */ ({
        act: async (page) => {
          await intercept(page, /\/api\/v1\/home\?/, 'abort');
          await clientGo(page, '/zh-TW/cht');
          await page.locator('.error-state h2').waitFor();
          await page
            .locator('.home-hero__charm[data-loaded]')
            .first()
            .waitFor();
          await page.waitForTimeout(300);
        },
        expect: [
          { selector: '.home-hero h1', what: 'the introduction' },
          { selector: '.error-state button', what: 'retry' },
        ],
        name: scheme === 'dark' ? 'home-error-dark' : 'home-error',
        path: '/zh-TW/cht/about',
        scheme: scheme === 'dark' ? 'dark' : undefined,
        widths: [390, 1280],
      }),
  ),
  {
    // The new songs (P2Home 7, P2HomeStates 1): ten music cards in one row
    // of 240px columns (168px on phones). As on the new cards row, the
    // buttons show whenever the row runs past the screen, phones included:
    // they page through it, each disabled at its end.
    act: async (page) => {
      const width = page.viewportSize()?.width ?? 0;
      const row = page.locator('.home-songs__row');
      await row.scrollIntoViewIfNeeded();
      const tiles = await row.locator('.music-tile').count();
      if (tiles !== 10) throw new Error(`${tiles} new songs show`);
      const column = await row
        .locator('.music-tile')
        .first()
        .evaluate((tile) => Math.round(tile.getBoundingClientRect().width));
      const wanted = width <= 640 ? 168 : 240;
      if (column !== wanted)
        throw new Error(`a song is ${column}px wide, not ${wanted}`);
      const prev = page.locator('.home-songs .home-moves__button').first();
      const next = page.locator('.home-songs .home-moves__button').last();
      if (!(await next.isVisible())) throw new Error('no buttons show');
      const cardButtons = page.locator('.home-row .home-moves__button');
      if (!(await cardButtons.last().isVisible()))
        throw new Error('the new cards show no buttons');
      if (!(await prev.isDisabled()))
        throw new Error('prev works at the start');
      for (let step = 0; step < 6 && !(await next.isDisabled()); step++) {
        await next.click();
        await page.waitForTimeout(700);
      }
      if (!(await next.isDisabled())) throw new Error('next never stops');
      if (await prev.isDisabled()) throw new Error('prev is off at the end');
      const gap = await row.evaluate((el) =>
        Math.round(
          el.getBoundingClientRect().right -
            (el.lastElementChild?.getBoundingClientRect().right ?? 0),
        ),
      );
      if (Math.abs(gap) > 1)
        throw new Error(`the last song ends ${gap}px from the row's end`);
    },
    design: 'P2HomeStates',
    name: 'home-songs',
    path: '/zh-TW/cht',
    widths: [390, 1280],
  },
  {
    design: 'P2HomeDark',
    expect: [{ selector: '.home-songs .music-tile', what: 'new songs' }],
    name: 'home-dark',
    path: '/zh-TW/cht',
    phoneDesign: 'P2HomePhoneDark',
    scheme: 'dark',
    widths: [390, 1280],
  },
  {
    // The birthdays (P1Home 6, P1HomeStates 1): one column on a phone,
    // 240px or wider items on wider screens, the first one today with its
    // pill, and only playable members, each a link to their page.
    act: async (page) => {
      const width = page.viewportSize()?.width ?? 0;
      const list = page.locator('.home-birthdays ul');
      await list.scrollIntoViewIfNeeded();
      const { columns, items, links, minWidth, today } = await list.evaluate(
        (ul) => {
          const all = [...ul.querySelectorAll('.home-birthdays__item')];
          return {
            columns: getComputedStyle(ul).gridTemplateColumns.split(' ').length,
            items: all.length,
            links: all.filter((item) => item.matches('a[href*="/members/"]'))
              .length,
            minWidth: Math.min(
              ...all.map((item) => item.getBoundingClientRect().width),
            ),
            today: all.findIndex((item) => item.matches('.is-today')),
          };
        },
      );
      if (items < 2) throw new Error(`only ${items} birthdays show`);
      if (links !== items) throw new Error('a birthday is not a member link');
      if (today !== 0) throw new Error('the first birthday is not today');
      if (!(await page.locator('.home-birthdays__today').first().isVisible()))
        throw new Error('the birthday today has no pill');
      if (width <= 640 && columns !== 1)
        throw new Error(`phone birthdays run in ${columns} columns`);
      if (width > 640 && minWidth < 240)
        throw new Error(`a birthday is ${minWidth}px wide, under 240`);
    },
    name: 'home-birthdays',
    path: '/zh-TW/cht',
    phoneDesign: 'P2HomePhone',
    widths: [390, 1280],
  },
  {
    design: 'P1Cards',
    expect: [
      { selector: '.display-button', what: 'display settings button' },
      { selector: '.card-tile__section h3', what: 'skill sections' },
      {
        selector: '.site-footer a[href$="/about"]',
        what: 'footer link to the about page',
      },
    ],
    // The tiles' rarity stars turn into the animated star once it loaded,
    // and back into the still one under prefers-reduced-motion.
    act: async (page) => {
      /** @param {boolean} animated */
      const starIs = (animated) =>
        page.waitForFunction(
          ([pattern, expected]) =>
            new RegExp(pattern).test(
              document
                .querySelector('.card-tile__stars img')
                ?.getAttribute('src') ?? '',
            ) === expected,
          /** @type {const} */ ([rarityAnimation.source, animated]),
          { timeout: 5000 },
        );
      await starIs(true);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await starIs(false);
    },
    name: 'cards',
    path: '/zh-TW/cht/cards',
  },
  { name: 'cards-en', path: '/en/eng/cards' },
  { name: 'cards-ja', path: '/ja/jpn/cards' },
  {
    act: async (page) => {
      const total = await count(page);
      await typeSearch(page, fixtureMember ?? '');
      const shown = await count(page);
      if (!(shown > 0 && shown < total)) {
        throw new Error(
          `searching ${fixtureMember} shows ${shown} of ${total} cards`,
        );
      }
    },
    name: 'search',
    path: '/zh-TW/cht/cards',
    widths: [390, 1280],
  },
  {
    // The search text has not arrived: the box waits and the list is whole.
    act: async (page) => {
      const total = await count(page);
      await page.route(searchTextRequest, () => {});
      await page.locator('#card-search').fill(fixtureMember ?? '');
      await page.locator('.list-search__spinner').waitFor();
      await page.locator('.list-search-status[role="status"]').waitFor();
      if ((await count(page)) !== total)
        throw new Error('the list filtered before the search text loaded');
    },
    name: 'search-loading',
    path: '/zh-TW/cht/cards',
    widths: [390, 1280],
  },
  {
    act: async (page) => {
      await page.route(searchTextRequest, (route) => route.abort());
      await page.locator('#card-search').fill(fixtureMember ?? '');
      await page.locator('.list-search-status[role="alert"]').waitFor();
    },
    name: 'search-error',
    path: '/zh-TW/cht/cards',
    widths: [390, 1280],
  },
  {
    // The search text fails to load, then loads on retry and filters.
    act: async (page) => {
      const total = await count(page);
      await page.route(searchTextRequest, (route) => route.abort());
      await page.locator('#card-search').fill(fixtureMember ?? '');
      const status = page.locator('.list-search-status[role="alert"]');
      await status.waitFor();
      // Focusing the box asks for the search text, and the keyword asks
      // again once it applies, 150 ms after typing stops. Let that second
      // request fail too before the text comes back, or it loads on its own
      // and the retry button is gone before the click.
      await page.waitForURL((url) => url.searchParams.has('q'));
      await status.waitFor();
      await page.unroute(searchTextRequest);
      await status.locator('button').click();
      await status.waitFor({ state: 'detached' });
      // The keyword applies 150 ms after typing stops, which may be later
      // than the retry.
      await page
        .waitForFunction(
          (n) => {
            const shown = Number(
              document.querySelector('.list-count b')?.textContent,
            );
            return shown > 0 && shown < n;
          },
          total,
          { timeout: 5000 },
        )
        .catch(async () => {
          throw new Error(
            `after the retry ${await count(page)} of ${total} cards show`,
          );
        });
    },
    name: 'search-retry',
    path: '/zh-TW/cht/cards',
    widths: [1280],
  },
  {
    act: async (page) => {
      await typeSearch(page, 'zzzzqqq');
      await page.locator('.empty-state').waitFor();
    },
    design: 'P1Empty',
    expect: [
      {
        selector: '.empty-state h2',
        what: 'empty-state heading',
      },
    ],
    name: 'empty',
    path: '/zh-TW/cht/cards',
    widths: [390, 1280],
  },
  {
    design: 'P1Error',
    expect: [{ selector: '.error-state h1', what: 'error heading' }],
    name: 'error',
    path: '/zh-TW/kor/cards',
    widths: [390, 1280],
  },
  ...[
    ['rarity', 'P1FilterRarity'],
    ['attribute', 'P1FilterAttr'],
    ['specialization', 'P1FilterSpec'],
    ['member', 'P1FilterMember'],
  ].map(([name, design], index) => ({
    act: openFilter(index),
    design,
    name: `filter-${name}`,
    path: '/zh-TW/cht/cards',
    rules: /** @type {const} */ ('overflow'),
    widths: [390, 768, 1280],
  })),
  {
    // Technique up, boosting the cute type, as in the design; then exclude
    // the first matching skill. The chips count cards given everything else.
    act: async (page) => {
      await page.locator('.list-filters .filter-chip').nth(4).click();
      const chip = (label) =>
        page.locator('.skill-dialog .skill-chip', { hasText: label }).first();
      await chip('技巧UP').click();
      await page.waitForURL(/eff=technique/);
      await page
        .locator('.skill-section')
        .nth(3)
        .locator('.skill-chip', { hasText: '可愛' })
        .click();
      await page.waitForURL(/tgt=attr/);
      const kinds = page.locator('.skill-kind');
      await kinds.first().waitFor();
      if ((await kinds.count()) > 1) {
        await kinds.first().click();
        await page.waitForURL(/skx=/);
      }
      // The head and the search box stay put: only the body scrolls.
      if (await page.locator('.skill-dialog').evaluate((el) => el.scrollTop))
        throw new Error('the skill dialog scrolled its head away');
      const footer = await page.locator('.skill-dialog__foot b').innerText();
      const shown = await count(page);
      if (Number(footer) !== shown)
        throw new Error(
          `the dialog says ${footer} cards, the list shows ${shown}`,
        );
    },
    design: 'P1FilterSkill',
    expect: [
      { selector: '.skill-kind', what: 'matching skills' },
      { selector: '.skill-chip:disabled', what: 'disabled zero-count chips' },
    ],
    name: 'filter-skill',
    path: '/zh-TW/cht/cards',
    rules: /** @type {const} */ ('overflow'),
    widths: [390, 1280],
  },
  {
    // A skill filter in the URL filters the server-rendered list.
    act: async (page) => {
      const shown = await count(page);
      if (!(shown > 0 && shown < 24))
        throw new Error(`?eff=technique shows ${shown} of 24 cards`);
    },
    name: 'filter-skill-url',
    path: '/zh-TW/cht/cards?eff=technique',
    widths: [1280],
  },
  {
    act: async (page) => {
      await page.locator('.list-filters .filter-chip').nth(5).click();
      const shapes = page.locator('.connect-shape:not(:disabled)');
      await shapes.first().waitFor();
      await shapes.nth(0).click();
      await page.waitForURL(/ext=/);
      await shapes.nth(1).click();
    },
    design: 'P1ConnectFilter',
    expect: [
      {
        selector: '.connect-shape[aria-pressed="true"]',
        what: 'picked ranges',
      },
    ],
    name: 'filter-connect',
    path: '/zh-TW/cht/cards',
    rules: /** @type {const} */ ('overflow'),
    widths: [390, 768, 1280],
  },
  {
    // One member with only 3★ cards: the 5★ option matches nothing and is
    // disabled.
    act: async (page) => {
      await page.locator('.list-filters .filter-chip').nth(0).click();
      await page.locator('.filter-option--disabled').first().waitFor();
    },
    expect: [
      { selector: '.filter-option--disabled', what: 'a disabled option' },
    ],
    name: 'filter-facets',
    path: '/zh-TW/cht/cards?chr=1',
    rules: /** @type {const} */ ('overflow'),
    widths: [390, 1280],
  },
  {
    act: async (page) => {
      await page.locator('.display-button').click();
      await page.locator('.display-panel').waitFor();
    },
    design: 'P1Cards',
    designPanel: true,
    expect: [{ selector: '.display-row', what: 'display rows' }],
    name: 'display',
    path: '/zh-TW/cht/cards',
    rules: /** @type {const} */ ('overflow'),
    widths: [390, 1280],
  },
  {
    // Turn the passive skill (on by default) off, drag the connect effect
    // (last by default) to the top, and move the leader skill up with the
    // keyboard: the tiles follow the new order.
    act: async (page) => {
      await page.locator('.display-button').click();
      const row = (name) =>
        page.locator(`.display-row[data-section="${name}"]`);
      await row('passive').locator('.display-row__toggle').click();
      const handle = await row('connect')
        .locator('.display-row__handle')
        .boundingBox();
      const top = await row('stats').boundingBox();
      if (!handle || !top) throw new Error('display rows not laid out');
      await page.mouse.move(handle.x + 12, handle.y + 16);
      await page.mouse.down();
      await page.mouse.move(handle.x + 12, top.y + 4, { steps: 8 });
      await page.mouse.up();
      await row('leader').locator('.display-row__handle').focus();
      await page.keyboard.press('ArrowUp');
      // Dragged past the end of the list, a row takes the last slot.
      const grip = await row('stats')
        .locator('.display-row__handle')
        .boundingBox();
      const list = await page.locator('.display-panel__list').boundingBox();
      if (!grip || !list) throw new Error('display rows not laid out');
      await page.mouse.move(grip.x + 12, grip.y + 16);
      await page.mouse.down();
      await page.mouse.move(grip.x + 12, list.y + list.height + 40, {
        steps: 8,
      });
      await page.mouse.up();
      const last = await page
        .locator('.display-row')
        .last()
        .getAttribute('data-section');
      if (last !== 'stats')
        throw new Error(`the last display row is ${last}, not stats`);
      await page.keyboard.press('Escape');
      const titles = (
        await page
          .locator('.card-tile')
          .first()
          .locator('.card-tile__section h3')
          .allTextContents()
      ).map((title) => title.trim());
      if (titles[0] !== '協力效果')
        throw new Error(`the first tile section is ${titles[0]}, not 協力效果`);
      if (titles.includes('被動技能'))
        throw new Error('the passive skill is still shown');
    },
    name: 'display-reorder',
    path: '/zh-TW/cht/cards',
    widths: [1280],
  },
  {
    act: async (page) => {
      await page.locator('.sort-button').click();
      await page.locator('.sort-list').waitFor();
    },
    design: 'P1Sort',
    name: 'sort',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
    widths: [390, 1280],
  },
  {
    act: async (page) => {
      for (const box of (await page.locator('.card-tile__compare').all()).slice(
        0,
        5,
      )) {
        await box.click();
      }
      await page.locator('.compare-tray').waitFor();
    },
    // The tray's reference is the one at the bottom of P1Cards; P1Compare is
    // the compare page.
    design: 'P1Cards',
    name: 'compare',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
    widths: [390, 1280],
  },
  {
    // Five cards side by side as in P1Compare; then the controls: one card's
    // level and bloom change its stats and skill levels and go into the
    // address, "set all to max" undoes that, "only rows that differ" hides
    // rows, and removing a card takes it out of the address.
    act: async (page) => {
      const rows = page.locator('.compare-row');
      const heads = page.locator('.compare-card');
      if ((await heads.count()) !== compareIds.length)
        throw new Error(`${await heads.count()} cards are compared`);
      const first = (/** @type {number} */ row) =>
        rows.nth(row).locator('.compare-cell').first();
      const stat = await first(1).innerText();
      const active = await first(5).innerText();
      await heads.first().locator('input[type="number"]').fill('60');
      await heads.first().locator('input[type="number"]').press('Enter');
      await heads.first().locator('.compare-stepper button').first().click();
      await heads
        .first()
        .locator('.compare-bloom button', { hasText: '0' })
        .click();
      await page.waitForURL(
        (url) => url.searchParams.get('bloom')?.startsWith('0,') ?? false,
      );
      const url = new URL(page.url());
      if (
        !url.searchParams.get('lv')?.startsWith('59,') ||
        !url.searchParams.get('bloom')?.startsWith('0,')
      )
        throw new Error(`the address has lv/bloom ${url.search}`);
      if ((await first(1).innerText()) === stat)
        throw new Error('a lower level did not lower the stats');
      if (
        (await first(5).innerText()) === active ||
        !(await first(5).innerText()).startsWith('Lv.1')
      )
        throw new Error('bloom 0 did not show the Lv.1 active skill');
      // Hovering a row tints all of it, the sticky label too; not the head.
      const tint = (/** @type {number} */ row) =>
        rows
          .nth(row)
          .evaluate((el) =>
            [el, el.firstElementChild].map(
              (part) => part && getComputedStyle(part).backgroundColor,
            ),
          );
      if (await page.evaluate(() => matchMedia('(hover: hover)').matches)) {
        const resting = await tint(2);
        await rows.nth(2).hover();
        const hovered = await tint(2);
        if (hovered[0] === resting[0] || hovered[1] !== hovered[0])
          throw new Error(
            `a hovered row is ${hovered.join(' / ')}, at rest ${resting.join(' / ')}`,
          );
        const head = await tint(0);
        await rows.nth(0).hover({ position: { x: 300, y: 40 } });
        if ((await tint(0))[0] !== head[0])
          throw new Error('hovering the head row tinted it');
        await page.mouse.move(0, 0);
      }
      await page.locator('.compare-controls__reset:visible').click();
      await page.waitForURL((url) => !url.searchParams.has('lv'));
      if ((await first(1).innerText()) !== stat)
        throw new Error('"set all to max" did not restore the stats');
      await page.locator('.compare-card__remove').last().click();
      await page.waitForURL(
        (url) => !url.search.includes(compareIds.at(-1) ?? ''),
      );
      if ((await heads.count()) !== compareIds.length - 1)
        throw new Error('removing a card left it in the table');
      // One card differs from nothing: the filter leaves only the head row.
      await page.goto(`${site.base}${comparePath.split(',')[0]}`);
      const all = await rows.count();
      await page.locator('.compare-controls__check input:visible').check();
      if (!(all > 1 && (await rows.count()) === 1))
        throw new Error(
          `"only rows that differ" left ${await rows.count()} of ${all} rows for one card`,
        );
      // Back to the five cards for the screenshot.
      await page.goto(`${site.base}${comparePath}`);
      await heads.nth(compareIds.length - 1).waitFor();
    },
    design: 'P1Compare',
    expect: [
      { selector: '.compare-stat__top', what: 'highest value marks' },
      { selector: '.compare-range svg', what: 'connect ranges' },
      { selector: '.compare-add__link', what: 'add-card column' },
    ],
    name: 'compare-page',
    path: comparePath,
    rules: 'overflow',
    widths: [390, 768, 1280],
  },
  {
    expect: [{ selector: '.empty-state h2', what: 'empty-state heading' }],
    name: 'compare-empty',
    path: '/zh-TW/cht/cards/compare',
    widths: [390, 1280],
  },
  {
    act: async (page) => {
      await page.locator('#card-search').focus();
      await page.keyboard.press('Tab');
    },
    name: 'focus',
    path: '/zh-TW/cht/cards',
    widths: [390, 1280],
  },
  {
    design: 'P1Detail',
    name: 'detail',
    path: `/zh-TW/cht/cards/${fixtureCard}`,
  },
  {
    // The share menu's image, which the page draws itself: the rendering
    // service, whose requests fail here, is only for browsers that cannot.
    act: async (page) => {
      await page.route(/assets\.invalid/, (route) =>
        route.fulfill({
          body:
            detailArtworkFor(route.request().url()) ??
            placeholderFor(route.request().url()),
          contentType: detailArtworkFor(route.request().url())
            ? 'image/webp'
            : 'image/svg+xml',
          headers: { 'Access-Control-Allow-Origin': '*' },
        }),
      );
      await page.locator('.share-menu__button').click();
      const download = page.waitForEvent('download');
      await page.locator('.share-menu [role="menuitem"]').last().click();
      const file = await (await download).path();
      const { height, width } = await page.evaluate(
        async (jpeg) => {
          const image = new Image();
          image.src = `data:image/jpeg;base64,${jpeg}`;
          await image.decode();
          return { height: image.naturalHeight, width: image.naturalWidth };
        },
        await readFile(file, 'base64'),
      );
      if (width !== 2400 || height !== 1260)
        throw new Error(`the saved image is ${width}×${height}`);
      await page.locator('.share-menu [role="menu"]').waitFor({
        state: 'detached',
      });
    },
    name: 'detail-download',
    path: `/zh-TW/cht/cards/${fixtureCard}`,
    widths: [1280],
  },
  { name: 'detail-en', path: `/en/cht/cards/${fixtureCard}`, widths: [390] },
  {
    act: async (page) => {
      const total = () => page.locator('.card-growth__total b').innerText();
      const before = await total();
      await page.locator('.card-growth__stages button').nth(1).click();
      await page.locator('.card-growth__slider').fill('37');
      await page.locator('.card-growth__details summary').click();
      if ((await total()) === before) {
        throw new Error(`level 37 at bloom 1 still totals ${before}`);
      }
      const current = await page
        .locator('.card-skills [aria-current="true"]')
        .allInnerTexts();
      if (current.filter((text) => text.startsWith('Lv.2')).length !== 1) {
        throw new Error(`bloom 1 marks ${current.length} levels, not one Lv.2`);
      }
    },
    name: 'detail-growth',
    path: `/zh-TW/cht/cards/${fixtureCard}`,
    widths: [390, 1280],
  },
  {
    act: async (page) => {
      await page.locator('.card-hero__member a').focus();
      await page.keyboard.press('Tab');
    },
    name: 'detail-focus',
    path: `/zh-TW/cht/cards/${fixtureCard}`,
    widths: [390, 1280],
  },
  {
    // Pressing the art moves the card into the viewer; closing it puts the
    // card back and returns the focus, and nothing on the page moves.
    act: async (page) => {
      const art = page.locator('.card-hero__screen');
      const place = () =>
        page.locator('.card-hero__controls').evaluate((it) => it.offsetTop);
      await art.click();
      await page.locator('.viewer .card-hero__artwork').waitFor();
      const before = await place();
      await page.keyboard.press('Escape');
      await page.locator('.viewer').waitFor({ state: 'detached' });
      if ((await place()) !== before)
        throw new Error('the page moved as the viewer closed');
      const button = page.locator('.card-hero__fullscreen');
      if (!(await button.evaluate((it) => it === document.activeElement)))
        throw new Error('the focus did not return to the button');
      await art.click();
      await page.locator('.viewer .card-hero__artwork').waitFor();
    },
    name: 'detail-viewer',
    path: `/zh-TW/cht/cards/${fixtureCard}`,
    widths: [390, 1280],
  },
  {
    // The long line played from its row: opened, with its progress, and the
    // button under the art in the same state. The Japanese is switched on.
    act: async (page) => {
      await playSilence(page, 20);
      await page.locator('.ja-switch').click();
      await page.locator('.voice-line__play').first().click();
      await page.locator('.voice-line--on .voice-line__time').waitFor();
      await page
        .locator('.card-hero__text-button--on[aria-pressed="true"]')
        .waitFor();
      if (await page.locator('.voice-line--folded').count())
        throw new Error('the playing line is still folded');
      const [rows, originals] = await Promise.all([
        page.locator('.voice-line').count(),
        page.locator('.voice-line__text--ja').count(),
      ]);
      if (rows !== 9 || originals !== rows)
        throw new Error(`${rows} voice lines with ${originals} originals`);
      await page.locator('.voice-lines').scrollIntoViewIfNeeded();
    },
    name: 'detail-voices',
    path: `/zh-TW/cht/cards/${fixtureCard}`,
    widths: [390, 1280],
  },
  {
    // The run answers no audio, so a line fails: its button retries.
    act: async (page) => {
      await page.locator('.voice-line__play').nth(3).click();
      await page.locator('.voice-line [role="status"]').waitFor();
    },
    name: 'detail-voices-failed',
    path: `/zh-TW/cht/cards/${fixtureCard}`,
    widths: [390, 1280],
  },
  {
    design: 'P1About',
    expect: [
      { selector: '.about-toc a[aria-current]', what: 'current section' },
      {
        selector: '.site-footer__version a[href$="/changelog"]',
        what: 'footer link to the changelog',
      },
    ],
    name: 'about',
    path: '/zh-TW/cht/about',
  },
  { name: 'about-en', path: '/en/cht/about', widths: [390, 1280] },
  // The legal pages: the contents beside the text on wide screens, folded
  // above it on narrow ones.
  {
    act: openLegalContents,
    design: 'P6Privacy',
    expect: legalParts,
    name: 'privacy',
    path: '/zh-TW/cht/privacy',
  },
  {
    design: 'P6PrivacyDark',
    expect: legalParts,
    name: 'privacy-dark',
    path: '/zh-TW/cht/privacy',
    scheme: 'dark',
    widths: [390, 1280],
  },
  {
    design: 'P6PrivacyEn',
    expect: legalParts,
    name: 'privacy-en',
    path: '/en/eng/privacy',
    widths: [390, 1280],
  },
  {
    expect: legalParts,
    name: 'privacy-ja',
    path: '/ja/jpn/privacy',
    widths: [390, 1280],
  },
  {
    design: 'P6Terms',
    expect: legalParts,
    name: 'terms',
    path: '/zh-TW/cht/terms',
  },
  {
    design: 'P6TermsDark',
    expect: legalParts,
    name: 'terms-dark',
    path: '/zh-TW/cht/terms',
    scheme: 'dark',
    widths: [390, 1280],
  },
  {
    design: 'P6TermsEn',
    expect: legalParts,
    name: 'terms-en',
    path: '/en/eng/terms',
    widths: [390, 1280],
  },
  {
    expect: legalParts,
    name: 'terms-ja',
    path: '/ja/jpn/terms',
    widths: [390, 1280],
  },
  {
    design: 'P1Changelog',
    expect: [
      { selector: '.changelog-entry time', what: 'version times' },
      {
        selector: '.changelog-entry__cards a',
        what: 'changed cards and songs',
      },
      { selector: '.changelog-entry__cards a[href*="/music/"]', what: 'songs' },
      { selector: '.changelog-entry details', what: 'a folded long list' },
    ],
    name: 'changelog',
    path: '/zh-TW/cht/changelog',
  },
  {
    act: async (page) => {
      const entries = page.locator('.changelog-entry');
      const before = await entries.count();
      await page.locator('.changelog-entry details summary').first().click();
      await page.locator('.changelog__more button').click();
      await page.locator('.changelog__more').waitFor({ state: 'detached' });
      const after = await entries.count();
      if (after <= before) {
        throw new Error(`earlier versions did not load: still ${after}`);
      }
      await page.locator('.changelog-entry a').first().focus();
    },
    name: 'changelog-more',
    path: '/zh-TW/cht/changelog',
    widths: [390, 1280],
  },
  { name: 'changelog-ja', path: '/ja/cht/changelog', widths: [390] },
  {
    design: 'P1Error',
    name: 'changelog-error',
    path: '/zh-TW/kor/changelog',
    widths: [390, 1280],
  },
  {
    act: async (page) => {
      await page.locator('.site-settings__button').click();
      await page.locator('.settings-panel__members button').first().waitFor();
    },
    design: 'P1Settings',
    designPanel: true,
    expect: [
      { selector: '.settings-panel select', what: 'language choices' },
      {
        selector: '.settings-panel__mode [aria-pressed="true"]',
        what: 'current color mode',
      },
      {
        selector: '.settings-panel__members [aria-pressed="true"]',
        what: 'current theme member',
      },
    ],
    name: 'settings',
    path: '/zh-TW/cht',
    // The open panel lies over the page's own controls.
    rules: 'overflow',
  },
  {
    // Dark mode and a member's theme apply at once and survive a reload.
    act: async (page) => {
      const theme = () =>
        page.evaluate(() => document.documentElement.dataset.theme);
      await page.locator('.site-settings__button').click();
      await page.locator('.settings-panel__mode button').nth(2).click();
      await page
        .locator('.settings-panel__search input')
        .fill(fixtureMemberAlias);
      const found = page.locator('.settings-panel__members button');
      if ((await found.count()) !== 1) {
        throw new Error(`${await found.count()} members match an alias`);
      }
      await found.click();
      await page.waitForFunction(
        (name) => document.documentElement.dataset.theme === name,
        `${fixtureMemberId}-dark`,
      );
      await page.reload();
      if ((await theme()) !== `${fixtureMemberId}-dark`) {
        throw new Error(`after a reload the page wears ${await theme()}`);
      }
      await page.locator('.site-settings__button').click();
      await page.locator('.settings-panel__members button').first().waitFor();
    },
    name: 'settings-dark',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
    widths: [390, 1280],
  },
  {
    // The browser offers to install the site: the header shows the button.
    act: async (page) => {
      await page.evaluate(() => {
        const offer = new Event('beforeinstallprompt', { cancelable: true });
        dispatchEvent(offer);
      });
    },
    design: 'P1Install',
    expect: [{ selector: '.site-install', what: 'install button' }],
    name: 'install',
    path: '/zh-TW/cht',
    widths: [390, 1280],
  },
  ...[undefined, /** @type {const} */ ('dark')].map((scheme) => ({
    // Every width between phone and desktop, which no design covers: the
    // header stays one 56px row (two on phones, with the navigation below),
    // with the install button offered so it is at its widest.
    act: async (/** @type {Page} */ page) => {
      await page.evaluate(() => {
        dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
      });
      await page.locator('.site-install').waitFor();
      const { height, width } = await page.evaluate(() => ({
        height: document.querySelector('.site-header')?.getBoundingClientRect()
          .height,
        width: innerWidth,
      }));
      if (width > 640 && height !== 56)
        throw new Error(`the header is ${height}px tall at ${width}px`);
    },
    name: scheme ? `header-${scheme}` : 'header',
    path: '/zh-TW/cht/cards',
    rules: /** @type {const} */ ('overflow'),
    scheme,
    widths: [390, 600, 641, 700, 767, 768, 820, 900, 1023, 1024, 1100, 1280],
  })),
  {
    // A page seen before opens offline, under the offline bar.
    act: async (page) => {
      await goOffline(page);
      await page.reload();
      await page.locator('.site-offline').waitFor();
    },
    design: 'P1OfflineCached',
    expect: [
      { selector: '.site-offline', what: 'offline bar' },
      { selector: '.card-hero__title-content h1', what: 'card name' },
    ],
    name: 'offline',
    path: `/zh-TW/cht/cards/${fixtureCard}`,
    widths: [390, 1280],
    worker: true,
  },
  {
    // A page never seen has no stored data: it says so instead of failing.
    act: async (page) => {
      await goOffline(page);
      await page.goto(
        new URL(`/zh-TW/cht/members/${fixtureMemberId}`, page.url()).href,
      );
      await page.locator('.error-state').waitFor();
    },
    design: 'P1OfflineMissing',
    expect: [
      { selector: '.site-offline', what: 'offline bar' },
      { selector: '.error-state a', what: 'link to the stored cards' },
    ],
    name: 'offline-missing',
    path: '/zh-TW/cht/cards',
    widths: [390, 1280],
    worker: true,
  },
  {
    // The results of a member's alias, with the header suggestions open as on
    // the board.
    act: async (page) => {
      await page.locator('.search-page .card-tile').first().waitFor();
      const field = page.locator('.site-header .site-search input');
      if (!(await field.isVisible())) {
        await page
          .locator('.site-header .site-search-box .header-icon')
          .click();
      }
      await field.focus();
      await page.locator('.search-suggest__option').first().waitFor();
      await page.keyboard.press('ArrowDown');
      const chosen = await page
        .locator('.search-suggest__option[aria-selected="true"]')
        .count();
      if (chosen !== 1) throw new Error(`${chosen} suggestions are chosen`);
    },
    design: 'P2Search',
    designPanel: true,
    expect: [
      { selector: '.search-member', what: 'member result' },
      { selector: '.search-page .card-tile', what: 'card results' },
      { selector: '.search-page .music-tile', what: 'song results' },
      { selector: '.search-page__filter', what: 'link to the card list' },
      {
        selector: '.search-page__filter--songs',
        what: 'link to the music list',
      },
      {
        selector: '.search-suggest__image--song',
        what: 'song suggestions',
      },
      { selector: '.search-suggest__option', what: 'suggestions' },
      { selector: '.search-suggest__all', what: 'link to every result' },
    ],
    name: 'search-results',
    path: `/zh-TW/cht/search?q=${fixtureMemberAlias}`,
    // The open suggestions lie over the page's own controls.
    rules: 'overflow',
  },
  {
    // Only songs match (P2SearchStates 2): the other categories and their
    // counts are left out, and the title is found without its dots.
    act: async (page) => {
      await page.locator('.search-page .music-tile').first().waitFor();
      const sections = await page.locator('.search-page__section').count();
      if (sections !== 1) throw new Error(`${sections} result sections show`);
      const counts = await page.locator('.search-page__counts').innerText();
      if (counts !== '歌曲 1') throw new Error(`the counts read "${counts}"`);
    },
    design: 'P2SearchStates',
    name: 'search-results-songs',
    path: '/zh-TW/cht/search?q=QED',
    widths: [390, 1280],
  },
  {
    // The search data fails, then loads on retry (P2SearchStates 2).
    act: async (page) => {
      await intercept(page, searchIndex, 'abort');
      await page.goto(
        new URL(`/zh-TW/cht/search?q=${fixtureMemberAlias}`, page.url()).href,
      );
      await page.locator('.search-none .part-error').waitFor();
    },
    design: 'P2SearchStates',
    expect: [{ selector: '.search-none .part-error button', what: 'retry' }],
    name: 'search-results-error',
    path: '/zh-TW/cht/about',
    widths: [390, 1280],
  },
  {
    act: async (page) => {
      await page.locator('.search-page .music-tile').first().waitFor();
    },
    design: 'P2SearchDark',
    name: 'search-results-dark',
    path: `/zh-TW/cht/search?q=${fixtureMemberAlias}`,
    scheme: 'dark',
    widths: [390, 1280],
  },
  {
    expect: [{ selector: '.search-none a', what: 'way on from no results' }],
    name: 'search-results-none',
    path: '/zh-TW/cht/search?q=xxxxx',
    widths: [390, 1280],
  },
  {
    design: 'P2Member',
    expect: [
      { selector: '.member-hero h1', what: 'member name' },
      { selector: '.member-palette li', what: 'official colors' },
      { selector: '.member-cards .card-tile', what: "the member's cards" },
      { selector: '.member-profile dd', what: 'the introduction' },
      {
        selector: '.member-tabs a[aria-current="page"]',
        what: 'the open tab',
      },
    ],
    name: 'member',
    path: `/zh-TW/cht/members/${fixtureMemberId}`,
  },
  {
    act: async (page) => {
      const [theme, dark] = await page.evaluate(() => [
        document.documentElement.getAttribute('data-theme'),
        matchMedia('(prefers-color-scheme: dark)').matches,
      ]);
      if (theme !== `${fixtureMemberId}-${dark ? 'dark' : 'light'}`) {
        throw new Error(`the page wears ${theme}, not the member's theme`);
      }
      await page.locator('.member-cards__head a').first().focus();
    },
    name: 'member-focus',
    path: `/zh-TW/cht/members/${fixtureMemberId}`,
    widths: [390, 1280],
  },
  {
    // Only one category while a line of another plays: the button of the
    // line carries the mark, and pressed again the chosen one shows them all.
    // The long line opens as it plays, and the Japanese is switched on.
    act: async (page) => {
      await playSilence(page, 20);
      const categories = page.locator(
        '.member-voices .category-buttons button',
      );
      const headings = page.locator('.member-voices h3');
      const all = await headings.count();
      if (all !== (await categories.count()))
        throw new Error('not every category shows at first');
      await page.locator('.voice-line__play').first().click();
      await page.locator('.voice-line--on').waitFor();
      await categories.last().click();
      await page.waitForURL(/voice=/);
      await categories.first().locator('svg').waitFor();
      if ((await headings.count()) !== 1)
        throw new Error('more than the chosen category shows');
      await page.locator('.ja-switch').click();
      await page.locator('.voice-line__play').first().click();
      await page.locator('.voice-line--on .voice-line__time').waitFor();
      if (await page.locator('.voice-line--on.voice-line--folded').count())
        throw new Error('the playing line is still folded');
      if ((await categories.first().locator('svg').count()) !== 0)
        throw new Error('two buttons carry the mark of the line that plays');
      await categories.last().click();
      await page.waitForURL((url) => !url.searchParams.has('voice'));
      if ((await headings.count()) !== all)
        throw new Error('the categories did not all come back');
      await page.locator('.member-voices').scrollIntoViewIfNeeded();
    },
    expect: [
      { selector: '.member-music__play', what: 'the profile music' },
      { selector: '.exchange', what: 'the exchanges' },
    ],
    name: 'member-voices',
    path: `/zh-TW/cht/members/${fixtureMemberId}/voices`,
  },
  {
    // One press plays both lines of an exchange. The partner is in the
    // address, and the music waits where it was.
    act: async (page) => {
      await playSilence(page, 2);
      const music = page.locator('.member-music__play');
      await music.click();
      await page.locator('.member-music__play[aria-label^="暫停"]').waitFor();
      await page
        .locator('.exchanges__partners [aria-checked="true"]')
        .press('ArrowRight');
      await page.waitForURL(/with=/);
      // The second line loads while the first one plays, not after it.
      const files = new Set();
      page.on('request', (request) => {
        if (request.url().endsWith('.flac')) files.add(request.url());
      });
      await page.locator('.exchange .voice-button').first().click();
      await page
        .locator('.exchange p:nth-of-type(1).exchange__line--now')
        .waitFor();
      if (files.size !== 2)
        throw new Error('the second line waits for the end of the first');
      await page
        .locator('.exchange p:nth-of-type(2).exchange__line--now')
        .waitFor();
      if (!(await music.getAttribute('aria-label'))?.startsWith('播放'))
        throw new Error('the music plays on under a spoken line');
      await page.locator('.exchanges').scrollIntoViewIfNeeded();
    },
    name: 'member-exchanges',
    path: `/zh-TW/cht/members/${fixtureMemberId}/voices`,
    widths: [390, 1280],
  },
  {
    // The run answers no audio: each kind of sound offers to try again.
    act: async (page) => {
      await page.locator('.exchange .voice-button').first().click();
      await page.locator('.exchange__failed').waitFor();
      await page.locator('.member-music__play').click();
      await page.locator('.member-music [role="status"]').waitFor();
    },
    name: 'member-voices-failed',
    path: `/zh-TW/cht/members/${fixtureMemberId}/voices`,
    widths: [390, 1280],
  },
  {
    // The room shows whole at every width, and the full art is as tall.
    act: async (page) => {
      const frames = page.locator('#full .picture-tile__frame');
      const art = await frames.first().boundingBox();
      const room = await frames.last().boundingBox();
      if (!art || !room) throw new Error('the full art or the room is missing');
      if (Math.abs(room.width / room.height - 16 / 9) > 0.02)
        throw new Error('the room is cut off');
      if (art.y === room.y && Math.abs(art.height - room.height) > 1)
        throw new Error('the full art and the room differ in height');
    },
    expect: [
      { selector: '#titles .picture-tile', what: 'titles' },
      { selector: '#outfits a.picture-tile', what: 'outfits with a card' },
    ],
    name: 'member-pictures',
    path: `/zh-TW/cht/members/${fixtureMemberId}/pictures`,
  },
  {
    // One category, opened from its address: its button is in view in the
    // row, another one takes its place, and pressed again all come back.
    act: async (page) => {
      const pressed = page.locator('.category-buttons [aria-pressed="true"]');
      const sections = page.locator('.gallery__section');
      const all = await page.locator('.category-buttons button').count();
      const box = await pressed.boundingBox();
      const width = page.viewportSize()?.width ?? 0;
      if (!box || box.x < 0 || box.x + box.width > width)
        throw new Error('the chosen category is out of view');
      if ((await sections.count()) !== 1)
        throw new Error('more than the chosen category shows');
      await page.locator('.category-buttons button').nth(3).click();
      await page.waitForURL(/image=stickers/);
      await pressed.click();
      await page.waitForURL((url) => !url.searchParams.has('image'));
      if ((await sections.count()) !== all)
        throw new Error('the categories did not all come back');
      await page.locator('.category-buttons button').last().click();
      await page.waitForURL(/image=icons/);
    },
    name: 'member-pictures-category',
    path: `/zh-TW/cht/members/${fixtureMemberId}/pictures?image=icons`,
    widths: [390, 1280],
  },
  {
    // The viewer: the arrow keys step through the section and past its end,
    // quick presses select no text, and closing it returns the focus to the tile.
    act: async (page) => {
      const tile = page.locator('#goods .picture-tile').first();
      const count = await page.locator('#goods .picture-tile').count();
      await tile.click();
      await page.locator('.viewer-dialog[open]').waitFor();
      await page.keyboard.press('ArrowLeft');
      const steps = page.locator('.viewer__source b');
      if ((await steps.innerText()) !== `${count} / ${count}`)
        throw new Error(`unexpected place: ${await steps.innerText()}`);
      // Quick presses step on without selecting the words around the button.
      await page.locator('.viewer__arrow--next').dblclick();
      if ((await page.evaluate(() => String(getSelection()))) !== '')
        throw new Error('quick presses select the text beside the button');
      await page.keyboard.press('Escape');
      if (!(await tile.evaluate((it) => it === document.activeElement)))
        throw new Error('the focus did not return to the tile');
      await page.locator('#full .picture-tile').last().click();
      await page.locator('.viewer-dialog[open]').waitFor();
    },
    name: 'member-picture',
    path: `/zh-TW/cht/members/${fixtureMemberId}/pictures`,
    widths: [390, 1280],
  },
  {
    // A tab opened in the browser whose data fails keeps the page around it
    // and loads on retry; data built before these pages says there is none.
    act: async (page) => {
      const pictures = /\/members\/[^/]+\/pictures/;
      await page.route(pictures, (route) => route.abort());
      await page.locator('.member-tabs a[href$="/pictures"]').click();
      await page.locator('.member-sections .part-error').waitFor();
      await page.unroute(pictures);
      await page.locator('.part-error__retry').click();
      await page.locator('.gallery').waitFor();
      const voices = /\/members\/[^/]+\/voices/;
      await page.route(voices, (route) =>
        route.fulfill({
          body: '{"error":{"code":"member_not_found"}}',
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          status: 404,
        }),
      );
      await page.locator('.member-tabs a[href$="/voices"]').click();
      await page.locator('.member-sections__empty').waitFor();
    },
    name: 'member-tabs',
    path: `/zh-TW/cht/members/${fixtureMemberId}`,
    widths: [390, 1280],
  },
  {
    // Members outside the playable roster have no page, so the list leaves
    // them out: every member drawn is a link with their icon.
    act: async (page) => {
      if ((await page.locator('.members-group__blank').count()) !== 0)
        throw new Error('the list shows a member without an icon');
      const shown = await page.locator('.members-group__link').count();
      if (shown === 0) throw new Error('the list shows no members');
      if ((await page.locator('a[href$="/members/chr-04005"]').count()) !== 0)
        throw new Error('the list shows a member outside the playable roster');
    },
    expect: [{ selector: '.members-group__link', what: 'member tiles' }],
    name: 'members',
    path: '/zh-TW/cht/members',
    widths: [390, 1280],
  },
  {
    // A member outside the playable roster has no page.
    design: 'P1NotFound',
    name: 'member-unplayable',
    path: '/en/cht/members/chr-04005',
    widths: [390, 1280],
  },
  {
    // An address no page matches gets the same page, inside the layout.
    act: async (page) => {
      if ((await page.locator('.site-header').count()) !== 1)
        throw new Error('the not-found page has no site header');
      const title = await page.title();
      if (!title.startsWith('找不到這一頁 | '))
        throw new Error(`unexpected title: ${title}`);
    },
    design: 'P1NotFound',
    expect: [{ selector: '.card-state__code', what: 'the 404 code' }],
    name: 'unknown-page',
    path: '/zh-TW/cht/no-such-page',
    widths: [390, 1280],
  },
  {
    design: 'P1NotFound',
    name: 'member-not-found',
    path: '/zh-TW/cht/members/chr-missing',
    widths: [390, 1280],
  },
  {
    design: 'P1Error',
    name: 'member-error',
    path: `/zh-TW/kor/members/${fixtureMemberId}`,
    widths: [390, 1280],
  },
  {
    design: 'P1Removed',
    name: 'detail-removed',
    path: `/zh-TW/cht/cards/${removedCard}`,
    widths: [390, 1280],
  },
  {
    design: 'P1NotFound',
    name: 'detail-not-found',
    path: '/zh-TW/cht/cards/card-missing',
    widths: [390, 1280],
  },
  {
    design: 'P1Error',
    name: 'detail-error',
    path: `/zh-TW/kor/cards/${fixtureCard}`,
    widths: [390, 1280],
  },
];

// Signing in and the account pages (P6*).
scenarios.push(...accountScenarios(now, clientGo));

// Loading states (P1Loading*): a page opened from another one waits for its
// data with a skeleton (here, held for good); once the data comes, what the
// skeleton stood for is where the skeleton was. A page the server rendered
// shows no skeleton (checked for every scenario below).
for (const loading of loadingPages) {
  scenarios.push(
    {
      act: async (page) => {
        await holdApi(page);
        await clientGo(page, loading.target);
        await page
          .locator('.loading-state:not(.loading-state--waiting)')
          .first()
          .waitFor();
      },
      design: loading.design,
      phoneDesign: loading.phoneDesign,
      expect: [
        { selector: '.loading-state[aria-busy="true"]', what: 'busy region' },
        { selector: '.loading-state [role="status"]', what: 'loading status' },
      ],
      name: `loading-${loading.name}`,
      path: '/zh-TW/cht/about',
      widths: [390, 1280],
    },
    {
      act: async (page) => {
        const release = await holdApi(page);
        await clientGo(page, loading.target);
        await page
          .locator('.loading-state:not(.loading-state--waiting)')
          .first()
          .waitFor();
        const before = await boxes(page, loading.still, loading.anchor);
        await release();
        // A page can wait for more than one part.
        await page.waitForFunction(
          () => !document.querySelector('.loading-state'),
        );
        const after = await boxes(page, loading.still, loading.anchor);
        // The screenshot waits for the pictures the data brought into view,
        // as long as they take to come (a hidden lazy one never does).
        await page
          .waitForFunction(
            () =>
              [...document.images]
                .filter((img) => img.getBoundingClientRect().top < innerHeight)
                .every((img) => img.complete),
            undefined,
            { timeout: 5000 },
          )
          .catch(() => {});
        const moved = loading.still.filter((_, index) => {
          const [was, now] = [before[index], after[index]];
          return (
            !was ||
            !now ||
            was.left !== now.left ||
            was.width !== now.width ||
            Math.abs(was.top - now.top) > (loading.slack ?? 0)
          );
        });
        if (moved.length)
          throw new Error(
            `the loaded page moved: ${moved
              .map(
                (selector) =>
                  `${selector} ${JSON.stringify(before[loading.still.indexOf(selector)])} → ${JSON.stringify(after[loading.still.indexOf(selector)])}`,
              )
              .join('; ')}`,
          );
      },
      name: `loading-${loading.name}-loaded`,
      path: '/zh-TW/cht/about',
      widths: [390, 1280],
    },
  );
}
// A wait of more than 10 seconds gives up with the error screen.
scenarios.push({
  act: async (page) => {
    await holdApi(page);
    await clientGo(page, '/zh-TW/cht/members');
    await page
      .locator('.card-state[role="alert"]')
      .waitFor({ timeout: 12_000 });
  },
  design: 'P1Error',
  name: 'loading-timeout',
  path: '/zh-TW/cht/about',
  widths: [390, 1280],
});

// Parts of a page that load on their own (P1LoadingParts): each waits with
// its request held, fails with it aborted, and (some) recovers on retry.
/**
 * Routes the requests a pattern matches: held for good, or failed.
 * @param {Page} page
 * @param {RegExp} pattern
 * @param {'abort' | 'hold'} how
 */
const intercept = (page, pattern, how) =>
  page.route(pattern, (route) => (how === 'abort' ? route.abort() : undefined));
const membersList = /\/api\/v1\/members\?/;
const skillsData = /fields=skills/;
const searchIndex = /\/api\/v1\/search-index/;
const movies = /\.webm(\?|$)/;
/** Opens the header search, on phones too, and types into it. */
async function typeHeaderSearch(/** @type {Page} */ page, text) {
  const field = page.locator('.site-header .site-search input');
  if (!(await field.isVisible())) {
    await page.locator('.site-header .site-search-box .header-icon').click();
  }
  await field.fill(text);
}
/**
 * Opens the card detail from another page with stored movies, so its art
 * movie and signature load in the browser.
 * @param {Page} page
 */
async function openDetailWithMovies(page) {
  await page.route(
    new RegExp(`/api/v1/cards/${fixtureCard}`),
    async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.media = {
        movieFull0: 'cdn/movie_full_0.usm/VideoClip/movie_full_0.webm',
        movieFull1: 'cdn/movie_full_1.usm/VideoClip/movie_full_1.webm',
        movieSign: 'cdn/movie_sign.usm/VideoClip/movie_sign.webm',
        voice: null,
      };
      await route.fulfill({ json: body, response });
    },
  );
  await clientGo(page, `/zh-TW/cht/cards/${fixtureCard}`);
}
const partsWidths = [390, 1440];
/** @type {Scenario[]} */
/**
 * A failed movie keeps the reader's switches on, and its corner badge stays
 * clear of the attribute icon and the star column.
 */
async function movieFailureChecks(page) {
  const off = await page
    .locator('.card-switch input[role="switch"]')
    .evaluateAll((inputs) => inputs.filter((input) => !input.checked).length);
  if (off) throw new Error(`${off} card switches turned off by a failure`);
  // Measured only when it is there: `boundingBox` would wait for it.
  const failed = page.locator('.card-media__failed');
  if (!(await failed.count())) return;
  const badge = await failed.boundingBox();
  if (!badge) return;
  for (const selector of ['.card-hero__attr', '.card-hero__stars']) {
    const box = await page.locator(selector).boundingBox();
    if (
      box &&
      badge.x < box.x + box.width &&
      box.x < badge.x + badge.width &&
      badge.y < box.y + box.height &&
      box.y < badge.y + badge.height
    )
      throw new Error(`the movie's error badge covers ${selector}`);
  }
}

const partsScenarios = [
  {
    act: async (page) => {
      await intercept(page, membersList, 'hold');
      await page.locator('.site-settings__button').click();
      await page
        .locator('.settings-panel .loading-state:not(.loading-state--waiting)')
        .waitFor();
    },
    design: 'P1LoadingParts',
    expect: [
      { selector: '.settings-panel [aria-busy="true"]', what: 'busy members' },
      {
        selector: '.settings-panel .loading-state [role="status"]',
        what: 'loading status',
      },
      { selector: '.settings-panel__current', what: 'current theme' },
    ],
    name: 'parts-settings-loading',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
  },
  {
    act: async (page) => {
      await intercept(page, membersList, 'abort');
      await page.locator('.site-settings__button').click();
      await page.locator('.settings-panel .part-error').waitFor();
    },
    expect: [{ selector: '.settings-panel__current', what: 'current theme' }],
    name: 'parts-settings-error',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
  },
  {
    // A failed member list loads on retry.
    act: async (page) => {
      await intercept(page, membersList, 'abort');
      await page.locator('.site-settings__button').click();
      await page.locator('.settings-panel .part-error').waitFor();
      await page.unroute(membersList);
      await page.locator('.settings-panel .part-error button').click();
      await page.locator('.settings-panel__members button').first().waitFor();
    },
    name: 'parts-settings-retry',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
    widths: [1440],
  },
  {
    act: async (page) => {
      await intercept(page, skillsData, 'hold');
      await page.locator('.list-filters .filter-chip').nth(4).click();
      await page
        .locator('.skill-dialog .loading-state:not(.loading-state--waiting)')
        .waitFor();
    },
    expect: [
      { selector: '.skill-dialog [aria-busy="true"]', what: 'busy skills' },
      { selector: '.skill-dialog__foot button', what: 'done button' },
    ],
    name: 'parts-skill-loading',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
  },
  {
    act: async (page) => {
      await intercept(page, skillsData, 'abort');
      await page.locator('.list-filters .filter-chip').nth(4).click();
      await page.locator('.skill-dialog .part-error').waitFor();
    },
    name: 'parts-skill-error',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
  },
  {
    act: async (page) => {
      await intercept(page, searchIndex, 'hold');
      await typeHeaderSearch(page, fixtureMemberAlias);
      await page.locator('.search-suggest__sk-row').first().waitFor();
    },
    design: 'P2LoadingSearch',
    expect: [
      { selector: '.search-suggest [aria-busy="true"]', what: 'busy rows' },
      { selector: '.search-suggest__sk-row', what: 'skeleton rows' },
    ],
    name: 'parts-suggest-loading',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
  },
  {
    act: async (page) => {
      await typeHeaderSearch(page, 'zzzzqqq');
      await page.locator('.search-suggest__none').waitFor();
    },
    name: 'parts-suggest-none',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
  },
  {
    act: async (page) => {
      await intercept(page, searchIndex, 'abort');
      await typeHeaderSearch(page, fixtureMemberAlias);
      await page.locator('.search-suggest .part-error').waitFor();
    },
    name: 'parts-suggest-error',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
  },
  {
    // The index fails, then loads on retry and suggests.
    act: async (page) => {
      await intercept(page, searchIndex, 'abort');
      await typeHeaderSearch(page, fixtureMemberAlias);
      await page.locator('.search-suggest .part-error').waitFor();
      await page.unroute(searchIndex);
      await page.locator('.search-suggest .part-error button').click();
      await page.locator('.search-suggest__option').first().waitFor();
    },
    name: 'parts-suggest-retry',
    path: '/zh-TW/cht/cards',
    rules: 'overflow',
    widths: [1440],
  },
  {
    act: async (page) => {
      await intercept(page, movies, 'hold');
      await openDetailWithMovies(page);
      await page.locator('.card-media__loading').waitFor();
      await page.locator('.card-media__sign-loading').waitFor();
    },
    name: 'parts-movie-loading',
    path: '/zh-TW/cht/about',
  },
  {
    act: async (page) => {
      await intercept(page, movies, 'abort');
      await openDetailWithMovies(page);
      await page.locator('.card-media__failed').waitFor();
      // The signature fails without a word.
      await page
        .locator('.card-media__sign-loading')
        .waitFor({ state: 'detached' });
      await movieFailureChecks(page);
    },
    name: 'parts-movie-error',
    path: '/zh-TW/cht/about',
  },
  {
    // Retry with the switch still on: the movie is asked for again and the
    // loading pill comes back.
    act: async (page) => {
      await intercept(page, movies, 'abort');
      await openDetailWithMovies(page);
      await page.locator('.card-media__failed').waitFor();
      await page.unroute(movies);
      await intercept(page, movies, 'hold');
      const asked = page.waitForRequest(movies);
      await page.locator('.card-media__failed button').click();
      await asked;
      await page.locator('.card-media__loading').waitFor();
      await movieFailureChecks(page);
    },
    name: 'parts-movie-retry',
    path: '/zh-TW/cht/about',
    widths: [390],
  },
  {
    // Pictures that fail give way to words.
    act: async (page) => {
      // Every picture fails: the game's art and the site's own icons. The
      // fixture's cards have no art, so the list opened here gets some.
      await page.route('**/*', (route) =>
        route.request().resourceType() === 'image'
          ? route.abort()
          : route.fallback(),
      );
      await page.route(/\/api\/v1\/cards\?/, async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        for (const card of body.cards ?? [])
          card.images = { thumbnail: `cdn/thumb_${card.id}.webp` };
        await route.fulfill({ json: body, response });
      });
      await page.reload();
      await clientGo(page, '/zh-TW/cht/cards');
      await page.locator('.card-tile__fallback').first().waitFor();
      await page.locator('.card-tile__attr-text').first().waitFor();
      await page.locator('.card-tile__stars--text').first().waitFor();
      await page.locator('.card-tile__stat .stat-icon--text').first().waitFor();
      if (await page.locator('.site-brand__logo').count())
        throw new Error('the header still shows a broken logo');
    },
    name: 'parts-images-error',
    path: '/zh-TW/cht/about',
  },
  {
    // Pictures held back show their hints, which go as the pictures come.
    act: async (page) => {
      const held = [];
      await page.route(/assets\.invalid/, (route) => void held.push(route));
      await page.reload();
      const hinted = () =>
        page.evaluate(
          () =>
            [...document.querySelectorAll('.members-group__link img')].filter(
              (img) =>
                getComputedStyle(img).backgroundImage.includes('gradient'),
            ).length,
        );
      await page.waitForTimeout(600);
      if (!(await hinted())) throw new Error('waiting pictures show no hint');
      await page.unroute(/assets\.invalid/);
      await Promise.all(held.map((route) => route.fallback()));
      await page.waitForTimeout(600);
      const left = await hinted();
      if (left) throw new Error(`${left} pictures kept their hint`);
    },
    name: 'parts-pictures-waiting',
    path: '/zh-TW/cht/members',
  },
  {
    // Pictures that are there while the page's scripts are busy, as cached
    // ones are, never show a hint.
    act: async (page) => {
      await page.addInitScript(() => {
        // The pictures that were there already as their hint first showed.
        window.hintedPictures = [];
        const seen = new Set();
        const look = () => {
          for (const img of document.querySelectorAll('img.pic')) {
            if (
              seen.has(img) ||
              !getComputedStyle(img).backgroundImage.includes('gradient')
            )
              continue;
            seen.add(img);
            if (img.complete) window.hintedPictures.push(img.src);
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
        addEventListener('DOMContentLoaded', () => {
          const until = performance.now() + 1200;
          while (performance.now() < until);
        });
      });
      await page.reload();
      await page.waitForTimeout(500);
      const hinted = await page.evaluate(() => [
        ...new Set(window.hintedPictures),
      ]);
      if (hinted.length)
        throw new Error(`a hint flashed on ${hinted.join(', ')}`);
    },
    name: 'parts-pictures-cached',
    path: '/zh-TW/cht/members',
  },
  {
    act: async (page) => {
      await page.route(/assets\.invalid/, (route) => route.abort());
      await page.reload();
      await page.locator('.members-group__blank').first().waitFor();
      const broken = await page
        .locator('.members-group__link img')
        .evaluateAll((imgs) =>
          imgs.filter((img) => img.complete && !img.naturalWidth),
        );
      if (broken.length) throw new Error(`${broken.length} broken avatars`);
    },
    name: 'parts-avatars-error',
    path: '/zh-TW/cht/members',
  },
  {
    act: async (page) => {
      await intercept(page, /\/api\/v1\/versions\?.*cursor=/, 'hold');
      await page.locator('.changelog__more button').click();
      await page.locator('.changelog-entry--sk').first().waitFor();
    },
    expect: [
      { selector: '.changelog__more[aria-busy="true"]', what: 'busy button' },
      { selector: '.changelog__more .spin', what: 'button spinner' },
    ],
    name: 'parts-changelog-loading',
    path: '/zh-TW/cht/changelog',
  },
  {
    act: async (page) => {
      await intercept(page, /\/api\/v1\/versions\?.*cursor=/, 'abort');
      await page.locator('.changelog__more button').click();
      await page.locator('.changelog__more [role="alert"]').waitFor();
      await page
        .locator('.changelog__more')
        .evaluate((more) => more.scrollIntoView({ block: 'center' }));
    },
    name: 'parts-changelog-error',
    path: '/zh-TW/cht/changelog',
  },
  {
    act: async (page) => {
      const more = page.locator('.changelog__more button');
      while (await more.count()) {
        await more.click();
        await page.waitForFunction(
          () => !document.querySelector('.changelog__more button[disabled]'),
        );
      }
      // Shown in frame, so the end of the list can be reviewed.
      await page
        .locator('.changelog__end')
        .evaluate((end) => end.scrollIntoView({ block: 'center' }));
    },
    name: 'parts-changelog-end',
    path: '/zh-TW/cht/changelog',
  },
].map((scenario) => ({ widths: partsWidths, ...scenario }));
scenarios.push(...partsScenarios);

/** The designs drawn in dark mode, by the name of their light design. */
const darkDesigns = new Set([
  'P1Cards',
  'P1Compare',
  'P1LoadingParts',
  'P1Detail',
  ...loadingPages.map((loading) => loading.design),
]);

// The pages and menus again with the system set to dark, which the site
// follows by default. Each takes the dark design of its page where there is
// one; the phone frame is a light design, so it is left out.
scenarios.push(
  ...scenarios
    .filter((scenario) =>
      [
        'cards',
        'compare',
        'compare-page',
        'detail',
        'detail-focus',
        'detail-growth',
        'detail-voices',
        'detail-voices-failed',
        'display',
        'empty',
        'error',
        'filter-attribute',
        'filter-connect',
        'filter-facets',
        'filter-member',
        'filter-rarity',
        'filter-skill',
        'filter-specialization',
        'focus',
        'home',
        ...loadingPages.map((loading) => `loading-${loading.name}`),
        ...partsScenarios
          .filter((scenario) => !scenario.name.endsWith('-retry'))
          .map((scenario) => scenario.name),
        'member',
        'member-exchanges',
        'member-focus',
        'member-picture',
        'member-pictures',
        'member-voices',
        'members',
        'search',
        'search-results',
        'sort',
      ].includes(scenario.name),
    )
    .map((scenario) => ({
      ...scenario,
      design:
        scenario.design && darkDesigns.has(scenario.design)
          ? `${scenario.design}Dark`
          : undefined,
      name: `${scenario.name}-dark`,
      phoneDesign: undefined,
      scheme: /** @type {const} */ ('dark'),
    })),
);

// Runs in the page: the boxes `layoutProblems` judges.
function measure() {
  /** @param {Element} el */
  const visible = (el) =>
    el.checkVisibility() && el.getClientRects().length > 0;
  /** @param {Element} el */
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return {
      bottom: r.bottom + scrollY,
      left: r.left,
      right: r.right,
      top: r.top + scrollY,
    };
  };
  /** @param {Element} el */
  const label = (el) => {
    const text = (el.getAttribute('aria-label') ?? el.textContent ?? '')
      .trim()
      .replaceAll(/\s+/g, ' ')
      .slice(0, 24);
    const cls = el.classList[0] ? `.${el.classList[0]}` : '';
    return `${el.tagName.toLowerCase()}${cls} "${text}"`;
  };
  const blocks = [
    document.querySelector('.site-header'),
    ...document.querySelectorAll('.site-main > .page-stack > *'),
    document.querySelector('.site-footer'),
  ].filter(
    (el) =>
      el instanceof Element &&
      visible(el) &&
      !['fixed', 'sticky'].includes(getComputedStyle(el).position),
  );
  // Under an open modal dialog nothing else on the page can be pressed.
  const reachable = document.querySelector('dialog:modal') ?? document;
  const targets = [
    ...reachable.querySelectorAll(
      'button, select, [role="button"], label:has(input), .site-nav a, a.hd-btn, a.header-icon',
    ),
  ].filter(
    (el) =>
      visible(el) &&
      !el.closest('.compare-tray') &&
      // A target inside another target is part of it.
      !el.parentElement?.closest('button, label:has(input)'),
  );
  const grid = document.querySelector('.card-grid');
  // Anything in a card tile that leaves its row's content box (the row minus
  // padding) or the tile itself, such as a stats row too wide for a
  // 4-column tile: a grid row grows to its content and the tile clips it.
  const overflowing = [...document.querySelectorAll('.card-tile > *')]
    .filter((row) => visible(row))
    .flatMap((row) => {
      const tile = /** @type {HTMLElement} */ (row.parentElement);
      const tileRect = tile.getBoundingClientRect();
      const rect = row.getBoundingClientRect();
      const style = getComputedStyle(row);
      const left =
        Math.max(rect.left, tileRect.left + tile.clientLeft) +
        Number.parseFloat(style.paddingLeft) -
        0.5;
      const right =
        Math.min(
          rect.right,
          tileRect.left + tile.clientLeft + tile.clientWidth,
        ) -
        Number.parseFloat(style.paddingRight) +
        0.5;
      const out = [...row.querySelectorAll('*')].find((el) => {
        const box = el.getBoundingClientRect();
        return (
          box.width > 1 &&
          !el.closest('.hd-sr') &&
          (box.left < left || box.right > right)
        );
      });
      if (!out) return [];
      const box = out.getBoundingClientRect();
      return [
        `${label(out)} at ${Math.round(box.left)}–${Math.round(box.right)} in ${Math.round(left)}–${Math.round(right)}`,
      ];
    });
  // A mask is fetched with CORS, which the asset host allows only in answers
  // to CORS requests: a file the page also draws plainly may come from the
  // browser's cache without that, and the mask is lost.
  /** @param {string} value */
  const addresses = (value) =>
    [...value.matchAll(/url\("([^"]+)"\)/g)]
      .map(([, address]) => address)
      .filter((address) => new URL(address).origin !== location.origin);
  const plain = new Set(
    [...document.images]
      .filter((image) => image.crossOrigin === null)
      .map((image) => image.src),
  );
  /** @type {Set<string>} */
  const masks = new Set();
  for (const element of document.querySelectorAll('body *')) {
    const style = getComputedStyle(element);
    for (const address of addresses(style.maskImage)) masks.add(address);
    for (const value of [style.backgroundImage, style.borderImageSource])
      for (const address of addresses(value)) plain.add(address);
  }
  const lostMasks = [...masks].filter((address) => plain.has(address));
  // Tiles in one grid row share their rows (subgrid): the member and stats
  // lines start at the same height whether a title takes one line or two.
  const misaligned = [];
  /** @type {Map<number, Element[]>} */
  const gridRows = new Map();
  for (const tile of document.querySelectorAll('.card-grid > .card-tile')) {
    if (!visible(tile)) continue;
    const top = Math.round(tile.getBoundingClientRect().top);
    gridRows.set(top, [...(gridRows.get(top) ?? []), tile]);
  }
  for (const tiles of gridRows.values()) {
    for (const part of ['.card-tile__member', '.card-tile__stats']) {
      const tops = tiles.flatMap((tile) => {
        const el = tile.querySelector(part);
        return el ? [el.getBoundingClientRect().top] : [];
      });
      if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 1)
        misaligned.push(
          `${part} at ${tops.map((top) => Math.round(top)).join('/')}`,
        );
    }
  }
  const footer = document.querySelector('.site-footer');
  return {
    blocks: blocks.map((el) => ({ box: box(el), name: label(el) })),
    columns: grid
      ? getComputedStyle(grid).gridTemplateColumns.split(' ').length
      : null,
    footerGap: footer
      ? Math.round(innerHeight - footer.getBoundingClientRect().bottom)
      : null,
    lostMasks,
    misaligned,
    overflowing,
    pageHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    stacked: document.querySelector('.site-main > .page-stack') !== null,
    targets: targets.map((el) => ({ box: box(el), name: label(el) })),
    viewportWidth: innerWidth,
  };
}

/** The response keys of each `fields` value of `GET /cards` (as in apps/api). */
/** @type {Record<string, string[]>} */
const cardFieldKeys = {
  cards: [],
  connect: ['connectEffects', 'connectExtents'],
  costumes: ['costumes'],
  searchText: ['searchTextByCardId'],
  skillText: ['skillTexts'],
  skills: ['skills'],
};

/**
 * Waits until the service worker has stored the page and what it loaded
 * (icons and fonts included, or the page opens offline without them), then
 * cuts the network. Game images are left out: the fake asset host never
 * answers.
 * @param {import('playwright').Page} page
 */
async function goOffline(page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.waitForFunction(async () => {
    const wanted = [
      location.href,
      ...performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((url) => !url.startsWith('https://assets.invalid/')),
      // The font files in use, which mostly come from the browser's memory
      // and are missing from the list above.
      ...[...document.styleSheets].flatMap((sheet) => {
        try {
          return [...sheet.cssRules].flatMap((rule) => {
            if (!(rule instanceof CSSFontFaceRule)) return [];
            const range = rule.style.getPropertyValue('unicode-range');
            const used = [...document.fonts].some(
              (face) =>
                face.status === 'loaded' &&
                face.family ===
                  rule.style
                    .getPropertyValue('font-family')
                    .replaceAll('"', '') &&
                face.weight === rule.style.getPropertyValue('font-weight') &&
                face.unicodeRange.replaceAll(' ', '') ===
                  range.replaceAll(' ', ''),
            );
            const url = /url\("?([^")]+)/.exec(
              rule.style.getPropertyValue('src'),
            )?.[1];
            return used && url ? [url] : [];
          });
        } catch {
          return [];
        }
      }),
    ];
    const names = await caches.keys();
    const caught = await Promise.all(
      wanted.map(async (url) => {
        for (const name of names)
          if (await (await caches.open(name)).match(url)) return true;
        return false;
      }),
    );
    return caught.every(Boolean);
  });
  await page.context().setOffline(true);
  // The offline switch did not stop the service worker's own requests on
  // every run (a page never seen loaded from the network while offline), so
  // they fail here too; the context's routes see them in Chromium.
  await page
    .context()
    .route('**/*', (route) => route.abort('internetdisconnected'));
}

/**
 * A fake API: the fixtures for cht, eng and jpn (cards, members, home and
 * 15 songs: the ten newest, four of the searched member's and one sung by the
 * whole roster); 503 for anything else. Card
 * details exist for one card in cht, and for its removed twin; the compare
 * page's cards answer with their growth only (`growth-cht.json`, what that
 * page reads); other card ids are a 404.
 */
async function startApi() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const game = url.searchParams.get('game');
    const cardId = /^\/api\/v1\/cards\/([^/]+)$/.exec(url.pathname)?.[1];
    const theme = /^\/api\/v1\/(themes\/[\w-]+\.css)$/.exec(url.pathname)?.[1];
    if (theme) {
      // A member's theme, for the one member the fixtures give colors to.
      const found = existsSync(join(fixtures, theme));
      res.statusCode = found ? 200 : 404;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
      res.end(found ? await readFile(join(fixtures, theme)) : '');
      return;
    }
    if (url.pathname === '/api/v1/search-index') {
      // The search documents of the cht fixtures: each member under its name
      // and aliases, each card under its name and its member's names.
      const read = async (name) =>
        JSON.parse(await readFile(join(fixtures, name), 'utf8'));
      const [{ members }, { cards }, { music }] = await Promise.all([
        read('members-cht.json'),
        read('cards-cht.json'),
        read('music-cht.json'),
      ]);
      const namesOf = new Map(
        members.map((member) => [
          member.id,
          [member.name, ...(member.aliases ?? [])].join('\n'),
        ]),
      );
      const blank = { costume: '', credit: '', group: '', member: '' };
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          documents: [
            ...members.map((member) => ({
              ...blank,
              id: `member:${member.id}`,
              kind: 'member',
              name: namesOf.get(member.id),
              ref: member.id,
            })),
            ...cards.map((card) => ({
              ...blank,
              id: `card:${card.id}`,
              kind: 'card',
              member: namesOf.get(card.characterId) ?? '',
              name: card.name,
              ref: card.id,
            })),
            ...music.map((song) => ({
              ...blank,
              group: song.singer ?? '',
              id: `song:${song.id}`,
              kind: 'song',
              member: song.characterIds
                .map((id) => namesOf.get(id) ?? '')
                .join('\n'),
              name: [song.title, song.titleJa, song.titleRubyJa].join('\n'),
              ref: song.id,
            })),
          ],
        }),
      );
      return;
    }
    if (url.pathname === '/api/v1/versions') {
      // The changelog, three versions to a page. After the fixture come
      // older made-up versions, every other one changing nothing, so the
      // page reads on past those and still has earlier pages to load.
      const path = join(fixtures, `versions-${game}.json`);
      if (existsSync(path)) {
        const fixture = JSON.parse(await readFile(path, 'utf8')).versions;
        const changing = fixture.filter(
          (/** @type {{ changes: unknown }} */ version) => version.changes,
        );
        const versions = [
          ...fixture,
          ...Array.from({ length: 40 }, (_, index) => ({
            ...changing[index % changing.length],
            builtAt: new Date(
              Date.UTC(2026, 5, 1) - index * 86_400_000,
            ).toISOString(),
            ...(index % 2 === 1 && {
              changes: { cards: { added: [], changed: [], removed: [] } },
            }),
            masterVersion: `older${String(index).padStart(2, '0')}`,
          })),
        ];
        const from = Number(url.searchParams.get('cursor') ?? 0);
        const next = from + 3 < versions.length ? String(from + 3) : null;
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            nextCursor: next,
            versions: versions.slice(from, from + 3),
          }),
        );
        return;
      }
    }
    const part = /^\/api\/v1\/members\/[^/]+\/(pictures|profile|voices)$/.exec(
      url.pathname,
    )?.[1];
    const file = cardId
      ? `card-${game}.json`
      : url.pathname.startsWith('/api/v1/members/')
        ? `member-${part ? `${part}-` : ''}${game}.json`
        : {
            '/api/v1/cards': `cards-${game}.json`,
            '/api/v1/home': `home-${game}.json`,
            '/api/v1/members': `members-${game}.json`,
            '/api/v1/meta': 'meta.json',
            '/api/v1/music': `music-${game}.json`,
          }[url.pathname];
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');
    if (!file || !existsSync(join(fixtures, file))) {
      res.statusCode = 503;
      res.end('{"error":{"code":"not_ready"}}');
    } else if (cardId && compareGrowth[cardId] && game === 'cht') {
      res.end(JSON.stringify({ growth: compareGrowth[cardId] }));
    } else if (cardId && ![fixtureCard, removedCard].includes(cardId)) {
      res.statusCode = 404;
      res.end('{"error":{"code":"card_not_found"}}');
    } else if (cardId === removedCard) {
      const detail = JSON.parse(await readFile(join(fixtures, file), 'utf8'));
      const builtAt = '2026-11-20T03:00:00.000Z';
      detail.card.id = removedCard;
      detail.card.removedAt = builtAt;
      // The name plate's pictures, which the other card has not: its shape
      // and the group label's are masks.
      detail.artwork = Object.fromEntries(
        [
          'groupBase',
          'titleBase',
          'titleGlitter',
          'titleGlow',
          'titleWave',
        ].map((kind) => [kind, `objects/${kind}.webp`]),
      );
      detail.lastSeen = { builtAt, masterVersion: '5be7710c0ffee' };
      res.end(JSON.stringify(detail));
    } else if (
      url.pathname === '/api/v1/cards' &&
      url.searchParams.get('fields')
    ) {
      // `fields` keeps the cards, the versions and the named sections, as the
      // real API does, so lazily loaded sections really load later.
      const body = JSON.parse(await readFile(join(fixtures, file), 'utf8'));
      const keep = new Set(['assetRevision', 'cards', 'masterVersion']);
      for (const field of url.searchParams.get('fields')?.split(',') ?? [])
        for (const key of cardFieldKeys[field] ?? []) keep.add(key);
      res.end(
        JSON.stringify(
          Object.fromEntries(
            Object.entries(body).filter(([key]) => keep.has(key)),
          ),
        ),
      );
    } else {
      res.end(await readFile(join(fixtures, file)));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  return { port: address.port, server };
}

/** A port nothing listens on right now. */
async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = probe.address();
  probe.close();
  if (!address || typeof address === 'string') throw new Error('no port');
  return address.port;
}

/** @param {number} apiPort */
async function startSite(apiPort) {
  const entry = join(root, 'apps/web/.output/server/index.mjs');
  if (!existsSync(entry)) {
    throw new Error(
      'apps/web/.output is missing: run corepack pnpm --filter @holodori/web build',
    );
  }
  const port = await freePort();
  const api = `http://127.0.0.1:${apiPort}/api/v1`;
  const clock = fileURLToPath(new URL('clock.mjs', import.meta.url));
  const child = spawn(process.execPath, ['--import', clock, entry], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      LAYOUT_NOW: now.toISOString(),
      NUXT_API_INTERNAL: api,
      NUXT_PUBLIC_API_BASE: api,
      // A host that resolves nowhere: the page's images are routed to stand-ins
      // below, and the service worker's own requests, which routes do not see,
      // fail instead of reaching the real asset host.
      NUXT_PUBLIC_ASSETS_BASE: 'https://assets.invalid',
      PORT: String(port),
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).status < 500) return { base, child };
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill();
  throw new Error('the site did not start');
}

/** Scenario names `--only` and `--changed` leave, or null for all. */
let only = args.only ? new Set(args.only.split(',')) : null;
if (args.changed) {
  const affected = affectedScenarios({
    changed: (await readFile(args.changed, 'utf8')).split('\n').filter(Boolean),
    routes:
      args.routes && existsSync(args.routes)
        ? JSON.parse(await readFile(args.routes, 'utf8'))
        : null,
    scenarios,
    sources: await readSources(join(root, 'apps/web/app')),
  });
  if (affected)
    only = only
      ? new Set([...only].filter((name) => affected.has(name)))
      : affected;
}
const [shard, shards] = (args.shard ?? '1/1').split('/').map(Number);
if (!shard || !shards || shard > shards)
  throw new Error(`--shard takes <i>/<n> with 1 <= i <= n, not ${args.shard}`);
/** Every state to render, in report order, with its place in the full run. */
const states = scenarios
  .filter((scenario) => !only || only.has(scenario.name))
  .flatMap((scenario) =>
    (scenario.widths ?? allWidths)
      .filter((w) => !args.width || String(w) === args.width)
      .map((width) => ({ scenario, width })),
  )
  .map((state, index) => ({ ...state, index }))
  // Every n-th state, so the slow ones (which come in runs) spread out.
  .filter(({ index }) => index % shards === shard - 1);
if (args.plan) {
  // What a run with these options would render, for CI to size its shards.
  console.log(
    JSON.stringify({
      only: only && [...only].join(','),
      states: states.length,
    }),
  );
  process.exit(0);
}

const api = args.site ? undefined : await startApi();
const site = api
  ? await startSite(api.port)
  : {
      base: /** @type {string} */ (args.site).replace(/\/$/, ''),
      child: undefined,
    };
// Loaded only now, so `--plan` runs without the workspace installed.
const { chromium } = await import('playwright');
const browser = await chromium.launch();
await rm(args.out, { force: true, recursive: true });
await mkdir(args.out, { recursive: true });

/** @type {Record<string, string[]>} */
const report = {};
/** Known gaps: expected elements of features not built yet. They do not fail
 * the run; they are listed in todo.json and index.html. */
/** @type {Record<string, string[]>} */
const todo = {};
/** The paths each scenario's pages visited, for `--changed` on later runs. */
/** @type {Record<string, string[]>} */
const routes = {};
/** @type {{ index: number, key: string, scenario: string, width: number, design: string | null }[]} */
const pairs = [];
/** Design screenshots by design, width and panel, shared between states. */
/** @type {Map<string, Promise<Buffer>>} */
const designShots = new Map();
/**
 * @param {string} name
 * @param {number} width
 * @param {boolean} panel
 */
function designShot(name, width, panel) {
  const id = `${name}|${width}|${panel}`;
  let shot = designShots.get(id);
  if (!shot) {
    shot = (async () => {
      const design = await browser.newPage({
        viewport: { height: 900, width },
      });
      try {
        await design.goto(`file://${join(designDir, `${name}.dc.html`)}`, {
          waitUntil: 'networkidle',
        });
        await design.addStyleTag({
          content: panel ? pinCss : pinCss + panelCss,
        });
        return await design.screenshot();
      } finally {
        await design.close();
      }
    })();
    designShots.set(id, shot);
  }
  return shot;
}
try {
  // States render in parallel; each page has its own browser context, so
  // routes, offline mode and service workers stay apart.
  let next = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(Number(args.jobs) || 1, states.length)) },
    async () => {
      while (next < states.length) {
        const state = /** @type {(typeof states)[number]} */ (states[next++]);
        await renderState(state.index, state);
      }
    },
  );
  await Promise.all(workers);
} finally {
  await browser.close();
  site.child?.kill();
  api?.server.close();
}
pairs.sort((a, b) => a.index - b.index);

/**
 * @param {number} index
 * @param {{ scenario: Scenario, width: number }} state
 */
async function renderState(index, { scenario, width }) {
  const key = `${scenario.name}-${width}`;
  const page = await browser.newPage({
    // A service worker's own requests pass the routes below unseen, so
    // only the scenarios about it run with one.
    colorScheme: scenario.scheme ?? 'light',
    serviceWorkers: scenario.worker ? 'allow' : 'block',
    viewport: { height: 900, width },
  });
  // A deployed site runs at the real date, which its pages must agree with.
  if (args.site === undefined) await page.clock.install({ time: now });
  const local = new URL(site.base).host;
  await page.route('**/*', (route) => {
    const host = new URL(route.request().url()).host;
    if (
      args.site !== undefined ||
      host === local ||
      host.startsWith('127.0.0.1') ||
      host.endsWith('fonts.googleapis.com') ||
      host.endsWith('fonts.gstatic.com')
    ) {
      return route.continue();
    }
    // Tiles on every page load the rarity star's animation: it gets the
    // design's still star, not a placeholder landscape.
    const artwork =
      /^(loading-)?detail/.test(scenario.name) ||
      rarityAnimation.test(route.request().url())
        ? detailArtworkFor(route.request().url())
        : charmFor(route.request().url());
    if (artwork) {
      return route.fulfill({ body: artwork, contentType: 'image/webp' });
    }
    return route.request().resourceType() === 'image'
      ? route.fulfill({
          body: placeholderFor(route.request().url()),
          contentType: 'image/svg+xml',
        })
      : route.abort();
  });
  if (scenario.account) await mockAccount(page, scenario.account, now);
  const visited = (routes[scenario.name] ??= []);
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame()) return;
    const path = new URL(frame.url()).pathname;
    if (!visited.includes(path)) visited.push(path);
  });
  /** @type {string[]} */
  const problems = [];
  page.on('pageerror', (error) =>
    problems.push(`page error: ${error.message}`),
  );
  try {
    await page.goto(site.base + scenario.path, {
      waitUntil: 'networkidle',
    });
    await page.evaluate(() => document.fonts.ready);
    // The search runs in the browser, so only its page waits when opened.
    if (
      !scenario.path.includes('/search') &&
      (await page.locator('.loading-state').count())
    )
      problems.push('a page the server rendered shows a loading state');
    await scenario.act?.(page);
    // An action may load a new page, whose fonts arrive afresh.
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    const measured = await page.evaluate(measure);
    const found = layoutProblems(measured);
    problems.push(
      ...(scenario.rules === 'overflow'
        ? found.filter((p) => p.startsWith('scrolls sideways'))
        : found),
    );
    const columns =
      expectedColumns[/** @type {keyof typeof expectedColumns} */ (width)];
    if (
      scenario.rules !== 'overflow' &&
      measured.columns !== null &&
      measured.columns !== columns
    ) {
      problems.push(
        `the card grid has ${measured.columns} columns (${columns} expected)`,
      );
    }
    if (measured.misaligned.length) {
      problems.push(
        `tile rows do not line up across a grid row: ${measured.misaligned.slice(0, 2).join(', ')}`,
      );
    }
    if (measured.lostMasks.length) {
      problems.push(
        `drawn both plainly and as a mask (see maskUrl): ${measured.lostMasks.slice(0, 2).join(', ')}`,
      );
    }
    if (measured.overflowing.length) {
      problems.push(
        `card content leaves its row's padding: ${measured.overflowing.slice(0, 3).join(', ')}`,
      );
    }
    // A short page still ends with the footer at the bottom of the window.
    if (
      measured.footerGap !== null &&
      measured.pageHeight <= 900 &&
      measured.footerGap > 1
    ) {
      problems.push(
        `the footer ends ${measured.footerGap}px above the window bottom`,
      );
    }
    for (const { pending: why, selector, what } of scenario.expect ?? []) {
      const present = (await page.locator(selector).count()) > 0;
      if (present) continue;
      if (why) todo[key] = [...(todo[key] ?? []), `${what} (${why})`];
      else problems.push(`missing: ${what} (${selector})`);
    }
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  }
  await page.screenshot({
    fullPage: !scenario.act,
    path: join(args.out, `${key}.png`),
  });
  await page.close();
  const designName =
    width >= designMinWidth
      ? scenario.design
      : width <= 390
        ? scenario.phoneDesign
        : undefined;
  if (designName && existsSync(designDir)) {
    await writeFile(
      join(args.out, `${key}.design.png`),
      await designShot(designName, width, Boolean(scenario.designPanel)),
    );
  }
  pairs.push({
    design: designName ?? null,
    index,
    key,
    scenario: scenario.name,
    width,
  });
  report[key] = problems;
  console.log(
    problems.length
      ? `✘ ${key}\n${problems.map((p) => `    ${p}`).join('\n')}`
      : `✔ ${key}`,
  );
}

await writeFile(
  join(args.out, 'report.json'),
  `${JSON.stringify(sortedByState(report), null, 2)}\n`,
);
await writeFile(
  join(args.out, 'todo.json'),
  `${JSON.stringify(sortedByState(todo), null, 2)}\n`,
);
await writeFile(
  join(args.out, 'routes.json'),
  `${JSON.stringify(routes, null, 2)}\n`,
);
await writeFile(
  join(args.out, 'pairs.json'),
  `${JSON.stringify(pairs, null, 2)}\n`,
);
await writeFile(
  join(args.out, 'index.html'),
  reviewPage({ pairs, report, todo }),
);

/**
 * The same record with its keys in report order, whatever order the states
 * finished in.
 * @param {Record<string, string[]>} record
 */
function sortedByState(record) {
  return Object.fromEntries(
    pairs
      .filter(({ key }) => key in record)
      .map(({ key }) => [key, record[key]]),
  );
}

const failed = Object.values(report).filter((p) => p.length).length;
console.log(
  `${Object.keys(report).length} screenshots in ${args.out}; ${failed} with problems`,
);
process.exitCode = failed ? 1 : 0;
