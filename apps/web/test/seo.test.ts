import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seoLinks, sitemapXml } from '../app/utils/seo.ts';

const origin = 'https://www.holodori.net';
const card = 'cards/card-00001-3-nrml-0000-00';

test('each site language has one indexed combination', () => {
  assert.equal(
    seoLinks(`/en/kor/${card}/`, origin)?.canonical,
    `${origin}/en/eng/${card}`,
  );
  assert.equal(
    seoLinks(`/zh-TW/chs/${card}`, origin)?.canonical,
    `${origin}/zh-TW/cht/${card}`,
  );
  assert.equal(seoLinks('/ja/eng/', origin)?.canonical, `${origin}/ja/jpn/`);
  assert.equal(
    seoLinks('/en/eng/music', origin)?.canonical,
    `${origin}/en/eng/music`,
  );
});

test('the indexed combinations point at each other', () => {
  assert.deepEqual(
    seoLinks(`/ja/kor/${card}`, origin)?.alternates.map(
      ({ href, hreflang }) => `${hreflang} ${href}`,
    ),
    [
      `ja ${origin}/ja/jpn/${card}`,
      `en ${origin}/en/eng/${card}`,
      `zh-Hant-TW ${origin}/zh-TW/cht/${card}`,
      `x-default ${origin}/ja/jpn/${card}`,
    ],
  );
});

test('addresses outside the locales have no links', () => {
  assert.equal(seoLinks('/', origin), null);
  assert.equal(seoLinks('/xx/jpn/cards', origin), null);
  assert.equal(seoLinks('/ja/xxx/cards', origin), null);
});

test('the sitemap lists every page once per site language', () => {
  const xml = sitemapXml(origin, {
    cards: ['card-1'],
    members: ['chr-00001'],
    music: ['m0001'],
  });
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => match[1],
  );
  // Home, about, privacy, terms, 4 lists, 3 detail pages and the member's 2
  // other pages, in 3 site languages.
  assert.equal(locs.length, 13 * 3);
  assert.equal(new Set(locs).size, locs.length);
  assert.ok(locs.includes(`${origin}/zh-TW/cht/music/m0001`));
  assert.ok(locs.includes(`${origin}/ja/jpn/`));
  assert.ok(locs.includes(`${origin}/en/eng/members/chr-00001/voices`));
  assert.ok(locs.includes(`${origin}/en/eng/members/chr-00001/pictures`));
  assert.ok(!locs.some((loc) => /search|compare|kor|ind|chs/.test(loc!)));
  assert.ok(
    xml.includes(
      `<url><loc>${origin}/en/eng/members/chr-00001</loc><xhtml:link rel="alternate" hreflang="ja" href="${origin}/ja/jpn/members/chr-00001"/>`,
    ),
  );
});
