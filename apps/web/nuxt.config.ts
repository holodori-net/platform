import { readdirSync } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { pictureScript } from './app/utils/picture-state';

/** The site's web fonts (Google Fonts). */
const fontStylesheet =
  'https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400..700&family=Noto+Sans+JP:wght@400..700&family=Noto+Sans+TC:wght@400..700&display=swap';

// The website: Nuxt with SSR on K3s, reading the API (docs/architecture.md).
export default defineNuxtConfig({
  app: {
    head: {
      link: [
        // The favicon and Apple touch icon follow the theme (layouts/default.vue).
        // The manifest does too, by the settings cookie, which a manifest
        // request carries only when asked to.
        {
          crossorigin: 'use-credentials',
          href: '/manifest.webmanifest',
          rel: 'manifest',
        },
        { href: 'https://fonts.googleapis.com', rel: 'preconnect' },
        {
          crossorigin: 'anonymous',
          href: 'https://fonts.gstatic.com',
          rel: 'preconnect',
        },
        {
          // One variable face per character range instead of one per weight:
          // with three static weights of three families it was 720 faces
          // (196 KB gzip); the range is 66 KB. The site's weights are 400,
          // 500 and 700 (800 clamps to 700, as it did with the static
          // weights). Fetched early here, applied by the script below once
          // loaded, so it does not hold back the first paint: text shows in
          // the fallback fonts until then (display=swap did that for the
          // font files already). Without scripts, the <noscript> copy
          // applies it.
          href: fontStylesheet,
          // Read with CORS, so the page can tell the service worker which
          // font files it uses.
          crossorigin: 'anonymous',
          rel: 'preload',
          as: 'style',
        },
      ],
      meta: [
        { content: 'width=device-width, initial-scale=1', name: 'viewport' },
      ],
      script: [
        // Before any picture of the page, for their loading hints.
        { innerHTML: pictureScript, tagPosition: 'head' },
        {
          // A stylesheet added by a script does not block rendering. The
          // link is not a head tag of the app, so hydration leaves it alone.
          innerHTML: `(()=>{const l=document.createElement('link');l.rel='stylesheet';l.crossOrigin='anonymous';l.href=${JSON.stringify(fontStylesheet)};document.head.append(l)})()`,
        },
      ],
      noscript: [
        {
          innerHTML: `<link rel="stylesheet" href="${fontStylesheet}">`,
        },
      ],
    },
  },
  compatibilityDate: '2026-12-01',
  css: [
    '@holodori/ui/tokens.css',
    '@holodori/ui/components.css',
    '~/assets/site.css',
  ],
  devtools: { enabled: false },
  nitro: {
    // The server build carries no built `@holodori/game-data` or
    // `@holodori/og`; the modules it needs are self-contained and taken from
    // source.
    alias: Object.fromEntries([
      ...[
        'language',
        'model/cards/connect-graph',
        'model/cards/stats',
        'model/skill-text',
      ].map((module) => [
        `@holodori/game-data/${module}`,
        fileURLToPath(
          new URL(`../../packages/game-data/src/${module}.ts`, import.meta.url),
        ),
      ]),
      ...readdirSync(new URL('../../packages/og/src', import.meta.url))
        .filter((file) => file.endsWith('.ts'))
        .map((file) => [
          `@holodori/og/${file.slice(0, -'.ts'.length)}`,
          fileURLToPath(
            new URL(`../../packages/og/src/${file}`, import.meta.url),
          ),
        ]),
    ]),
  },
  hooks: {
    // The list of the build's own files, which the service worker stores on
    // install so every page can start offline, not only those visited.
    'nitro:build:public-assets': async (nitro) => {
      const publicDir = nitro.options.output.publicDir;
      const files = await readdir(join(publicDir, '_nuxt'), {
        recursive: true,
        withFileTypes: true,
      });
      await writeFile(
        join(publicDir, 'build-files.json'),
        JSON.stringify(
          files
            .filter(
              (file) => file.isFile() && !file.parentPath.includes('builds'),
            )
            .map((file) =>
              join(
                '/_nuxt',
                file.parentPath.slice(join(publicDir, '_nuxt').length),
                file.name,
              ),
            )
            .sort(),
        ),
      );
    },
  },
  routeRules: {
    // For every answer, the build's files included. Browsers use HTTPS for a
    // year; other hosts of the domain are not covered. What depends on the
    // deployment is in server/middleware/security-headers.ts.
    '/**': {
      headers: {
        'referrer-policy': 'strict-origin-when-cross-origin',
        'strict-transport-security': 'max-age=31536000',
        'x-content-type-options': 'nosniff',
      },
    },
    // The game's icons are not named by content, so they are not cached for
    // good like the build's files: a day, then served while they refresh in
    // the background (Cloudflare used its 4-hour default without a header).
    '/game/**': {
      headers: {
        'cache-control':
          'public, max-age=86400, stale-while-revalidate=2592000',
      },
    },
    // The page without server rendering. The service worker stores it and
    // serves it for any address it has no stored page for while offline.
    '/app-shell': { ssr: false },
  },
  runtimeConfig: {
    /** The API as the server reaches it (in-cluster Service). */
    apiInternal: 'http://api.holodori.svc.cluster.local/api/v1',
    public: {
      /** The account service as browsers reach it. */
      accountApiBase: 'https://account-api.holodori.net',
      /** The API as browsers reach it. */
      apiBase: 'https://api.holodori.net/api/v1',
      /** The commit the image was built from (NUXT_PUBLIC_APP_VERSION). */
      appVersion: 'dev',
      /**
       * Where the stored assets (`objects/...`, the `images` paths of the
       * API) are served from (NUXT_PUBLIC_ASSETS_BASE, set by the
       * deployment). Empty, they resolve against the site's own origin.
       */
      assetsBase: '',
      /**
       * The GA4 measurement ID (NUXT_PUBLIC_GA_ID; empty turns Analytics
       * off). It is only used on `siteUrl` (plugins/analytics.client.ts).
       */
      gaId: 'G-3Z3154J0WR',
      /**
       * The rendering service (apps/render) that draws the link preview
       * images at the website's `/og/` paths (NUXT_PUBLIC_OG_BASE).
       */
      ogBase: 'https://og.holodori.net',
      siteUrl: 'https://www.holodori.net',
    },
  },
  typescript: { strict: true },
});
