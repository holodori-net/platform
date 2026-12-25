# Contributing

This guide covers the development environment, checks, commit format, and where code and tests live. The principles and rules every change must follow are in [AGENTS.md](AGENTS.md).

## Requirements

- Node.js 24 or later.
- pnpm, run through Corepack; the version is pinned in the `packageManager` field of the root `package.json`.
- Git (the commit hook needs it).

## Install

```sh
corepack pnpm install
```

During install, the `prepare` script points Git's `core.hooksPath` at `.githooks`, which enables commit message checks.

`@holodori-net/apis` comes from GitHub Packages (`.npmrc` only sets the registry). Installing it needs a token that can read the package. Add the line `//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}` to your user-level npmrc (`~/.npmrc`, or the file named by `NPM_CONFIG_USERCONFIG`); pnpm does not read auth settings from the repository's `.npmrc`. Keep the token itself only in the environment:

```sh
NODE_AUTH_TOKEN=$(gh auth token) corepack pnpm install
```

## Developing on Hangar

The machine you edit on can stay light: install, build, `check` and Playwright runs can go to a development container on Hangar, one per line of work. `scripts/hangar-dev.sh` manages it with the `hangar` and `gh` CLIs, in the project named by `HANGAR_PROJECT`:

```sh
scripts/hangar-dev.sh create main      # container dev-main, disk dev-main
scripts/hangar-dev.sh run main 'corepack pnpm install --frozen-lockfile && corepack pnpm check'
scripts/hangar-dev.sh run main 'corepack pnpm --filter @holodori/web build && corepack pnpm layout'
scripts/hangar-dev.sh shell main       # interactive shell in /work/src
scripts/hangar-dev.sh renew main       # another week before it expires
scripts/hangar-dev.sh remove main      # when the work is merged
```

- `create` makes `dev-<name>` from the Playwright image (Chromium and its system libraries) with 4 vCPUs and 8 GiB of memory, of which only 2 GiB is reserved (`memoryReserved`). The rest is borrowed from the tenant's shared pool, so development work never squeezes Garage or pipeline jobs, which reserve all their memory. The disk `dev-<name>` holds Node 24 with Corepack and the pnpm store across restarts. The only credential in the container is the GitHub Packages read token, written into its `/root/.npmrc` from `gh auth token` and never printed.
- `run` first copies the worktree's tracked and untracked (not ignored) files to `/work/src`. `node_modules` and build output stay there between runs. A file deleted locally stays in the copy until the container is recreated.
- Remove the container and its disk when the work is merged. As a backstop, both carry a `holodori.net/expires-at` annotation a week after `create`; the orchestrator deletes an expired `dev-*` container and, a pass later, its disk. `renew` pushes the expiry another week out when the work goes on longer.

## Checks

While developing, run only what your change affects:

```sh
corepack pnpm test:related
```

`test:related` (`scripts/related.mjs`) compares the working tree (including uncommitted and untracked files) with the merge base of `HEAD` and `origin/main` (use `--base <ref>` for another base), then runs:

- the full type check;
- ESLint and Prettier on the changed files only;
- the tests that import a changed file directly or indirectly, following relative imports, workspace package names (for example `@holodori/core`, through its `exports`), `import()` and `new URL(…, import.meta.url)`.

Changes to root configuration (`package.json`, `tsconfig*.json`, `eslint.config.js`, Prettier settings, `pnpm-workspace.yaml`) or the lockfile run every test. Non-TypeScript/JavaScript files in a package, or files no test imports, run all of that package's tests. Root Markdown files and `docs/` select no tests. `--list` prints the selected tests without running them.

Before opening a PR, run the full check once:

```sh
corepack pnpm check
```

`check` (`scripts/check.mjs`) runs these scripts in order and stops at the first failure:

| Script         | What it does                                               |
| -------------- | ---------------------------------------------------------- |
| `typecheck`    | `tsc --noEmit` over the whole workspace, tests included.   |
| `lint`         | ESLint, with no warnings allowed, then the colour check.   |
| `format:check` | Prettier in check mode.                                    |
| `test`         | Node's built-in test runner (`node --test`).               |
| `build`        | `tsc -b tsconfig.build.json` builds every package and app. |

When the working tree has no changes, a passing result is recorded as a Git note in `refs/notes/checks`, keyed by the commit's tree. Running `check` again on the same tree (for example after a rebase that did not change content) reports the earlier pass and exits; `corepack pnpm check --force` reruns it. A working tree with changes (untracked files included) always runs every step and records nothing. To share passing results: `git push origin refs/notes/checks`.

## Formatting

Prettier formats every supported file type, Markdown included (except `docs/design/`):

```sh
corepack pnpm format
```

## Commits

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(api): add cards endpoint`. `.githooks/commit-msg` checks them with `@commitlint/config-conventional`. To check every commit from `origin/main` to `HEAD`:

```sh
corepack pnpm lint:commits
```

## Layout

| Path        | Contents                                                             |
| ----------- | -------------------------------------------------------------------- |
| `apps/`     | Deployed services: `web`, `api` and `render`.                        |
| `packages/` | Shared packages: `core`, `game-data`, `og`, `ui` and `orchestrator`. |
| `scripts/`  | Repository scripts: checks, related-test selection, Git hook setup.  |
| `docs/`     | Architecture document and screen designs.                            |

### Where code goes

- Dependency direction follows `docs/architecture.md` and is enforced by ESLint: apps cannot import other apps, packages cannot import apps, and `@holodori/core` depends on no other workspace package.
- A package's `exports` point to `dist/` under the `production` condition and to `src/*.ts` by default. Development and tests run the TypeScript sources directly (Node type stripping), so only erasable syntax is allowed (`erasableSyntaxOnly`) and relative imports must use the `.ts` extension. Deployed images run the built `dist/` with `node --conditions=production`. Running a built entry point by hand needs the same flag (`node --conditions=production packages/orchestrator/dist/main.js …`); without it the packages resolve to their TypeScript sources, which a deployed image does not contain.
- K3s manifests do not live here; they live in `apps/holodori/` of the private GitOps repository (the Actions secret `GITOPS_REPOSITORY`, so logs mask it). After a merge to `main`, `.github/workflows/images.yml` builds the images and writes the new tags into the GitOps repository; a commit that only changes `docs/` or Markdown files builds nothing, so the deployed tag stays at the last commit that did. The deploy step (`.github/scripts/pin-image-tags.sh`) refuses a commit that is an ancestor of the one already deployed, so a run that finishes late cannot roll the deployment back.

## Images

Each image is built from the repository root. The install step reads GitHub Packages through the `npmrc` build secret, a file containing `//npm.pkg.github.com/:_authToken=<token>`:

| Image (`ghcr.io/holodori-net/holodori-…`) | Dockerfile                         | Runs                                                                                                                   |
| ----------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `account`                                 | `apps/account/Dockerfile`          | Google sign-in, website accounts and their linked game accounts; `dist/migrate.js` updates its schema.                 |
| `api`                                     | `apps/api/Dockerfile`              | The API service.                                                                                                       |
| `game-gateway`                            | `apps/game-gateway/Dockerfile`     | Player lookups in the game, for the other services; `dist/migrate.js` updates its schema.                              |
| `web`                                     | `apps/web/Dockerfile`              | The Nuxt site (`apps/web`), server-rendered.                                                                           |
| `render`                                  | `apps/render/Dockerfile`           | The OG and share image renderer.                                                                                       |
| `data`                                    | `packages/game-data/Dockerfile`    | The data build, the job the orchestrator starts once master and assets are done, and the sweep of unused stored files. |
| `orchestrator`                            | `packages/orchestrator/Dockerfile` | The scheduler and the render deploy hook, built on the tools' `contract` image of `tools.sha` (below).                 |

```sh
docker buildx build --platform linux/arm64 --load \
  --secret id=npmrc,src=$HOME/.npmrc -f packages/game-data/Dockerfile -t holodori-data .
```

Every Dockerfile downloads dependencies from the lockfile alone (`pnpm fetch`) before it copies the sources, so that layer is reused until `pnpm-lock.yaml`, `pnpm-workspace.yaml` or the root `package.json` changes. The build stage runs on the build machine's architecture for both target platforms, which is only correct while the deployed output holds no native addon; each Dockerfile fails the build if a `.node` file appears. A pull request that changes a Dockerfile, the lockfile or the workflow builds all images without pushing them.

The `data` and `orchestrator` images load environment variables from `/secrets/env` when that file exists (`node --env-file-if-exists`). Jobs on Hangar mount their credentials there, so their container specs carry no secret values; variables already set in the environment win.

### The tools' images

The pipeline tools (contract, master, assets, archive, mirror and their `hd` CLI) are private and live in the tools repository (the Actions secret `TOOLS_REPOSITORY`). Their images, `holodori-tools`, `holodori-contract` and `holodori-assets`, are built here, by `.github/workflows/tools-images.yml`: whoever merges to the tools' main starts it for that commit (with that repository's `scripts/platform.sh release`), the workflow checks the commit out with a read-only deploy key (`TOOLS_DEPLOY_KEY`), builds and pushes the three images tagged with it, runs the tools' checks on it, and only when both pass moves `tools.sha` on `main` to it (pushing with `PLATFORM_DEPLOY_KEY`, so `images.yml` runs on that commit). The orchestrator image is built on `holodori-contract:<tools.sha>`; the tools' job images are named with that commit too, so one platform commit always deploys one tools commit. `tools.sha` only moves to a descendant of the commit it names that is on the tools' main.

The tools repository runs no GitHub Actions, since a private repository's minutes are limited. `.github/workflows/tools-checks.yml` here runs its checks (`pnpm check`, commit messages, the Unity worker's tests) on a given commit; the tools' `scripts/platform.sh check` starts it for a pull request and reports the result there as a commit status. Two rules keep this safe in a public repository:

- Neither workflow may run on `pull_request`, `pull_request_target` or any other event a fork can cause, because both read the deploy key. They start by hand only (`workflow_dispatch`), which needs write access here.
- Their logs and caches are public, so the tools' tests and build steps must not print secrets, addresses or internal names.

The orchestrator runs the private steps as child processes of the tools' CLI (`TOOLS_CLI`, set by the image): `hd probe` for the versions and the jobs each step needs, `hd archive collect` and `hd mirror`, each with `--output <file>`, which receives `{"ok":true,"result":…}` or `{"ok":false,"error":{"name","message"}}`.

## Website changes

### Layout check and state screenshots

`corepack pnpm layout` (`scripts/web-layout/run.mjs`) builds nothing itself: build the site first with `corepack pnpm --filter @holodori/web build`. It then starts the built site against a local fake API, which serves `scripts/web-layout/fixtures/`. Playwright opens every page and interactive state at 390, 768, 1280 and 1600px:

- home and the card list in each site locale;
- the home page's introduction: its charms are different members, drawn in the browser, as many as the width shows, kept through a change of language and a retry, and one that fails to load, or home data that fails, leaves the band as it is;
- the search results of a member's alias with the header suggestions open and one chosen by keyboard, and a search that finds nothing (the fake API builds the search index from the `cht` fixtures);
- the install button when the browser offers to install, a seen page reloaded offline under the offline bar, and an unseen page opened offline (these two run with the service worker; every other scenario blocks it);
- a search that must narrow the list, the search box waiting for its data and failing to load it (with a retry that must work), and the empty, error, filter, sort, compare, keyboard-focus and phone-menu states;
- the compare page with five cards (one card's level (typed and stepped) and bloom must change its stats, skill levels and the address, "set all to max" must undo that, and the differing-rows filter and remove button must work, and a hovered row must tint, sticky label included, but not the head row) and without any;
- a card detail page, its level and bloom controls (which must change the total and the skill level in effect), keyboard focus, and its removed, not-found and error states;
- the member list, whose switch must show the members outside the playable roster (hidden by default) and keep that choice across a reload;
- a member's three pages: a spoken line that plays on while only another category shows, whose button then carries the mark, and all categories back again; an exchange, whose two lines play one after the other while the music pauses; sounds that fail to load; the pictures, one category of them opened from its address, and their viewer (arrow keys, and the focus back on the tile); and a tab whose data fails, loads on retry, or is not in the live data yet;
- the hints of pictures that are held back, gone once they come, and none in any frame for pictures that come while the page's scripts are busy;
- the loading state of the home, card list, card detail, member list, member, compare and search pages (P1Loading*): each page is opened from another one with its API requests held, so it shows its skeleton; a second run lets the data through and fails when what the skeleton stood for (the tiles, the panels) or the first block below it (the card's stats and skills, the compare table's rows, the next member group or search section) is not where the skeleton put it, give or take a card name's second line; and a wait held past 10 seconds must end on the error screen.

The run fails when:

- a page scrolls sideways;
- page-level blocks overlap or are less than 16px apart;
- a page does not lay out its blocks with `.page-stack`;
- tap targets overlap or are smaller than 24×24px;
- the card grid does not have the expected columns (1 at 390px, 2 at 768px, 4 at 1280px and wider);
- the footer of a page shorter than the window does not sit at the bottom;
- anything in a card tile leaves its row's padding or the tile (a stats row too wide for a 4-column tile, say), in every state including ticked;
- the tiles of one grid row do not line up: their member and stats lines must start at the same height (the tile rows are a subgrid);
- an element a scenario expects (`expect` in `run.mjs`) is missing;
- a page the server rendered shows a loading state (only the search results, which are found in the browser, may);
- a behaviour check fails (for example, typing a query must change the count).

An expected element marked `pending` (a part of the design that is not built yet) does not fail the run: it is listed in `web-layout-out/todo.json` instead. Drop `pending` in the PR that builds it.

Every state is saved to `web-layout-out/` as `<state>-<width>.png`. The P1 designs are desktop designs, so `<state>-<width>.design.png` from the matching file in `docs/design/` is rendered at 1280px and wider only, plus the `P2HomePhone*` and `P2LoadingHomePhone` boards at 390px for the home page. The pages and menus run a second time as `<state>-dark` with the browser set to prefer dark, which the site follows by default; the home, card list, compare and card detail states compare against `P2HomeDark`, `P1CardsDark`, `P1CompareDark` and `P1DetailDark`, and the loading states against the dark twin of their board; the designs' annotation pins and display-settings panel are hidden, and both the site and the design load the same placeholder images instead of live asset URLs. `web-layout-out/index.html` lays every state out as a row (state, site, design) for review. CI runs the same check, split over up to six machines (`--shard <i>/<n>`, joined by `scripts/web-layout/merge.mjs`), and keeps `web-layout-out/` as the `web-layout-<head sha>` artifact for 7 days. Every push to main renders every state; a PR renders only the states its changes can affect (`--changed`, see `scripts/web-layout/affected.mjs`): a changed page, component, composable or util is followed through the files that use it to the pages it reaches, and a state runs when it visited one of those pages on the last run on main (`routes.json`, kept in the Actions cache); a changed design file runs the states compared against it. Anything shared by every page (the layout, styles, plugins, packages, the run itself, the lockfile, `ci.yml`) runs everything, and a PR that touches nothing the site renders runs no layout job. `.github/workflows/pr-cleanup.yml` deletes the artifacts when the PR is merged or closed; reviewers download it from the PR's workflow run (`gh run download <run id> -n web-layout-<sha>`). `--only <state>,...` and `--width <px>` narrow a local run. States render in parallel, each in its own browser context, one per CPU by default; `--jobs <n>` sets how many (`--jobs 1` runs them one at a time, to tell a timing-sensitive failure from a real one). Screenshots are never committed.

The fixtures are minified API responses with 24 cards per game locale, taken from the live API: 12 with the longest names and the first 12 in order. Only what the website reads is kept: the card summaries with their skill texts, connect effects and costumes, members and groups, and the search text for `cht` (the search check uses it); `cht` keeps the whole roster with each member's names and icon path and the colors of the playable members, for the display settings and the member page, and `themes/` holds one member's stylesheet. `music-{game}.json` holds 15 songs of `GET /music` without their score efficiency (the cards do not show it by default) (the ten newest, which `home-{game}.json` also lists as `newSongs`, four sung by the member the search check looks for, and one sung by the whole roster), which the fake API also turns into song search documents. `versions-cht.json` is written by hand: versions with added, changed and removed cards, one without changes and one without a comparison, which the fake API serves three to a page. Refresh them when the payload shape changes or the website starts reading more of it.

`home-{cht,eng,jpn}.json` are the home responses as the API gives them. `card-cht.json` is the detail response of the card the P1Detail design shows, with only the rows of its `skills` section that say which effect each skill level has, and `member-cht.json` that card's member. `member-{profile,pictures,voices}-cht.json` are the parts of the page of the member the member scenarios open, with the exchanges of the first four partners only, and with another member's birthday pictures where they have none. In the card detail scenarios the asset images the design keeps in `docs/design/assets/detail/` are served in place of the placeholders, since the card face is built from masks, frames and icons that only read as a card when they are the real pictures. The fake API serves the card under its own id and, with `removedAt` and `lastSeen` set, as `card-removed`; any other card id is a 404, and any other game locale a 503.

### Design baseline

The files in `docs/design/` are the baseline. Match them closely: layout, spacing values, sizes, colors, typography and component shapes. Copy values from the design HTML rather than inventing new ones; page rhythm uses the tokens at the top of `apps/web/app/assets/site.css` (`--gap-block`, `--gap-group`, `--gap-section`, `--gap-footer`, `--page-inset`) on top of the `--space-1..8` scale. Deviate only where the design has no answer (responsive breakpoints, real data lengths, states the design does not show), and list each deviation with its reason in the PR description.

Keep `docs/design/` in step with the site: a pull request that changes what a page looks like or how it behaves carries the boards it implements, added or updated in `docs/design/` in the same pull request (the `.dc.html` files, the images they use under `docs/design/assets/`, and `canvas.json` when boards are added, removed or moved). Delete a board once the site no longer has what it shows, rather than leaving it beside its replacement. CI warns on a pull request that changes `apps/web/app/` pages, components, layouts or styles without touching `docs/design/`; a change that leaves the screens as they are (a refactor, a fix that restores the design) can ignore the warning and say so in the PR description. Images in `docs/design/assets/` carry no embedded metadata (strip EXIF, XMP and C2PA chunks before committing them).

### Theme colours

Every member has a light and a dark theme (`packages/ui/styles/tokens.css`, generated by `packages/game-data/src/theme-tokens.ts`), and the boards are drawn in the default one. In pages and components, write a board's colour as the token it stands for (`#b7113a` is `var(--text-brand)`, `#d6324f` is `var(--action)`, `#fff4f4` is `var(--surface-raised)` and so on), never as the literal, or it keeps the default theme's colour under every other member. A colour that must not follow the theme (drawn over a picture, video or jacket, a game or chart data colour, a shadow) stays a literal and carries a comment with the reason, `/* fixed-colour: drawn over the video */` (or `<!-- fixed-colour: … -->` before an element), which covers the rest of the rule. `scripts/check-colours.mjs`, part of `lint`, fails on any other colour literal in `apps/web/app/**/*.vue`.

### Privacy policy and terms of service

`/privacy` and `/terms` (`apps/web/app/utils/legal-privacy.ts` and `legal-terms.ts`, boards `P6Privacy*` and `P6Terms*`) describe what the site really does, so they are part of every change to its features. Before opening a PR that adds, changes or removes a feature, check whether either page has to change with it, and say in the PR description what you concluded. It usually does when the change:

- collects, stores, shows or deletes a new kind of personal data, or uses existing data for a new purpose;
- adds a cookie or browser storage, analytics, or a third party that receives visitors' data (fonts, embeds, login providers, hosting), or moves data to another region;
- changes how long data is kept, or how it is downloaded or deleted;
- adds a login method, account feature, or anything users can post or show each other.

When a page changes, change the text of every site language together (the clauses match one to one, and `apps/web/test/legal.test.ts` checks it), set `updated` to the day it goes live, and update the boards. The pages promise notice before some changes: a new use of the account data Google provides needs notice and consent first, a new use of other data and a material change to the terms are announced in advance. Plan that before the release, not after.

The Traditional Chinese and English texts are live and approved by the owner: get the owner's confirmation of the new wording before merging any change to them, however small. The Traditional Chinese one prevails; every other site language is translated from it clause by clause, in that language's formal legal style. A new site language comes with both texts.

### Loading, empty and error states

Every element that loads data or pictures after the page appears needs three states, designed and built in light and dark and checked at 390px and 1440px: loading, empty (where the result can be empty) and error, with a retry that leaves the rest of the page working. Whole pages follow the `P1Loading*` boards; parts of a page (panels, dialogs, suggestions, "load more", movies, WebGL, pictures) follow `P1LoadingParts`. A design that leaves one out is not finished.

- Data: reuse `useLoading` and `LoadingState` (`apps/web/app/composables/useLoading.ts`, `apps/web/app/components/LoadingState.vue`): the skeleton shows after 150ms of waiting, stays at least 300ms, and gives way to the error state after 10s; the waiting region has `aria-busy="true"` and a visually hidden `role="status"` text. A part's error is `PartError`.
- Whatever loads an asset shows that it is loading: every picture, sound, movie, font effect and piece of data, in a tile, a large picture or an enlarged view, on first entry and when switching.
- A loading state never holds content back. A cached asset shows at once: no flash of a loading state, no hiding a picture until a script or its `load` event says so, no fade-in, no minimum time for a picture's hint.
- Pictures: reserve their size (width and height or `aspect-ratio`) and load lazily when off screen. Give the `<img>` the class `pic`: its hint is drawn behind it after 0.2s by `utils/picture-state.ts`, inlined in the head, and goes when the picture is there, so nothing shows through a transparent one. `site.css` lists the variants (`pic--tint`, `pic--disc`, `pic--icon`, `pic-group` for pictures that belong together) and `<PictureNote>` adds the words on a large picture. Draw a picture as an `<img>`, not as a CSS background, which cannot tell that it has come or failed; key it by its address when that can change.
- An enlarged picture opens in `<PictureViewer>`, the site's only viewer: a page passes it the run of pictures (`ViewerPicture`: the original, the copy the page shows, name, source) and where to start, or puts something else, like the card with its movie, in its slot. It always shows the original file, larger than on the page. Never draw a page's own viewer or link to a picture file.
- A failed picture falls back to words with `v-img-error` (the card's name, the member's initial, the attribute or rarity in text), to an icon (`pic--icon`), or to nothing when it only decorates.
- Review: open each state with Playwright route delays and failures (`page.route` holding or aborting the request), not only on a fast local network, and check that nothing moves when the data arrives. Then check with a warm cache, frame by frame, that nothing flashes: on reload, back and forward, and navigation inside the site, with the processor slowed down. `corepack pnpm layout` has scenarios for each.

### Drawn images

- Who draws: the rendering service (`apps/render`) draws what other sites fetch, the link previews, because they do not run scripts. The browser draws what a visitor saves.
- One template: an image is a tree of `@holodori/og` (`packages/og/src/templates.ts`) wherever it is drawn. In the browser, `drawOgImage` (`apps/web/app/utils/og-image.ts`) builds the tree and `drawTree` (`og-canvas.ts`) paints it; a style it does not know throws, so add it there. Only drawings that are no layout, such as the notes of a song chart, are painted by hand.
- Shared steps: pictures from the asset host, tints, the file and its download come from `image-export.ts`; do not write them again in a component. Load the drawing code when the visitor asks for the image, not with the page.
- Storage: only images the data fixes (a card, a member, a song, a list) are stored, drawn ahead by the pregen job. Those of a visitor's own choice, such as a comparison, are answered from memory and kept by the CDN (`isDrawnOnRequest`).
- Addresses: one image has one address. It names everything the image depends on in a fixed order, and ends with the version (`shareImageAddress`), so that neither a new layout nor new data is hidden behind a cached image.
- Check a changed template in both renderers: save the image in the browser and compare it with the service's.

### Screenshot review

Every PR that changes what the website shows includes screenshots:

- before (production), after (the PR build) and the design;
- at least 390px and 1280px, plus 768px and 1600px for grids;
- every state the change touches: open menus and popovers, selections, empty and error states, hover and keyboard focus.

The after and design screenshots come from the CI artifact. Before screenshots of production, and the live screenshots after deploy, are taken the same way against the live site. Interact in a real browser as well: type, open menus, navigate on the client, and read the console for errors.

Review them side by side against this checklist:

- **Alignment**: edges line up with the page inset and with each other.
- **Spacing rhythm**: gaps come from the scale, and equal relations get equal gaps.
- **Wrapping**: rows wrap cleanly at every width, with no orphaned controls.
- **Truncation**: long names and texts end with an ellipsis or wrap; nothing is cut mid-glyph or overflows.
- **Tap targets**: at least 24×24px, 40px or more for primary controls on phones, and none overlapping.
- **Hover**: every `:hover` style sits inside `@media (hover: hover)` (`apps/web/test/hover-media.test.ts` checks it), and pointer handlers that mark a row or show a hover tip skip `pointerType === 'touch'`; otherwise a finger scrolling a list lights up every row it passes.
- **Direction**: the result follows the design file; every deviation is listed in the PR.

After the merge and deploy, take the same screenshots of the live site and check them again.

## Tests

- Tests live in each app's or package's `test/` directory as `*.test.ts` and run with `node --test`. Shared helpers and fixtures go in `test/fixtures/` (files not ending in `.test.ts` are not run as tests).
- Tests are deterministic and offline: inject dependencies and replace external systems (game API, S3, GitHub, Cloudflare) with fakes.
- A test that waits for a condition must stop waiting when the test ends: poll with `until(t, condition)` or pass `t.signal` to delays, never a bare `setTimeout` loop. Otherwise, after a timeout the runner marks the test failed but the loop keeps the test process alive.
- Time-based logic such as schedules and debouncing uses a fake clock (`mock.timers` from `node:test`) instead of real waiting.
- Tests that create Git repositories must not depend on the host's Git configuration: clear `GIT_*` environment variables and disable global and system config (see `scripts/check.test.mjs`).

## Secrets

- Secrets live only in K3s Sealed Secrets (in the GitOps repository). They never go into this repository, logs, test fixtures or error messages.
- This repository is public. Never put IP addresses, internal hostnames, cloud project ids, private repository names or personal email addresses in repository files, commit metadata (use a GitHub noreply address), or PR and issue text. Deployment values come from configuration, Kubernetes Secrets, or Actions secrets and variables (the `GITOPS_REPOSITORY` secret, for example), set where the code is deployed.
