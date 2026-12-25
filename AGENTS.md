# Agent guide

This guide is for everyone who changes this repository, coding agents included. Follow [CONTRIBUTING.md](CONTRIBUTING.md) for the development environment, checks, commit format and where code and tests live; [docs/architecture.md](docs/architecture.md) for system design; and [docs/design/](docs/design/) for screens.

## Before you start

- Read this guide and `docs/architecture.md`, then confirm the goal, what counts as done (and what evidence shows it), the scope, and what is out of scope.
- Keep existing changes: do not reset or overwrite changes left by others or by earlier work.
- Follow the patterns already in the repository. Do not refactor, reformat or reorder code unrelated to the task.

## Working on your own

- Decide reversible choices yourself (naming, structure, tooling within these rules, the order of work) and report them afterwards. Stop and ask only before steps that cannot be undone: making something public, rewriting published history, deleting data that has no other copy, or anything that needs the owner's own account.
- Verify before you report: run the thing, look at the result, and quote what you saw. "Returns 200" does not show a page works; a guess is not a cause, so say when something is unverified.
- Verify website behaviour in a real browser, not only the server-rendered HTML: interact with the page, navigate on the client, and read the console. Server rendering hides failures that only browsers hit; a missing CORS header once broke the card search while every server-rendered URL worked.
- Temporary artifacts are pruned automatically after merge: CI screenshots are deleted when the PR closes (and expire after 7 days), merged head branches are deleted, Kubernetes Jobs carry `ttlSecondsAfterFinished`, and the orchestrator deletes stale job containers and expired `dev-*` containers and disks on Hangar (see "How steps connect" in `docs/architecture.md`), so nobody needs a manual `hangar delete`. Anything created for one-time testing (debug pods, test Jobs, Hangar test containers, tailnet nodes, uploads, local clones) is removed when the test ends; tailnet nodes for jobs are ephemeral.
- Keep the documentation current: when a new rule, correction, mistake or better practice comes up, update this guide, CONTRIBUTING.md or the GitOps repository's README in the same piece of work.

## Language

- Write everything in this repository in English: code, comments, documentation, commit messages, PR titles and descriptions, and review replies.
- Non-English text is allowed only where it is data: game content, UI copy in `docs/design/`, and test inputs that exercise non-ASCII handling.

## Technology

- Strict TypeScript, Node 24 or later, ESM. Use pnpm only, run through Corepack (`corepack pnpm …`), with the version pinned in the `packageManager` field of `package.json`.
- Do not add a dependency when Node, the platform or a short script can do the job.
- Dependencies already listed in `docs/architecture.md` are pre-approved (for example Nuxt, PrimeVue, Tailwind, Hono, zod, MiniSearch, UnityPy). For any other new dependency, explain in the PR what it is for, why it is needed and which alternatives were considered.

## Design

- Build the smallest version that works first.
- Keep I/O, transport, storage, formatting and business logic apart so each can be tested on its own.
- Inject dependencies through a `deps` object as the first argument, for example `createThing({ logger, store }, options)`, and replace them with fakes in tests.
- Validate and normalize all external input before use: parse environment variables, paths, HTTP responses and deserialized data with zod.
- Initialization must be safe to run again. Writes that may be retried must account for repeated runs (key by content hash or version, and check whether the output already exists).
- When a new implementation replaces an old one, delete the code, configuration, dependencies and tests that are no longer used in the same change.
- Implement screens from `docs/design/`, which are the baseline: match them closely and copy their values (see "Website changes" in CONTRIBUTING.md). Where the design has no answer, choose the smallest sensible behaviour and list it as a deviation in the PR.
- Colours in pages and components are theme tokens (`var(--text-brand)`), not the default theme's literal values; a colour that must not follow the theme is marked `/* fixed-colour: <reason> */` (see "Theme colours" in CONTRIBUTING.md).
- A pull request that changes a screen updates the boards it implements in `docs/design/` in the same pull request, and deletes boards the site no longer matches (see "Design baseline" in CONTRIBUTING.md).
- Every change to a feature includes a check of the privacy policy and the terms of service: when what the site collects, stores, shares or offers changes, update every language and the date in the same pull request, and say in the PR what you concluded; the live Traditional Chinese and English wording changes only with the owner's confirmation (see "Privacy policy and terms of service" in CONTRIBUTING.md).
- Enlarging a picture always goes through the shared `<PictureViewer>` with the original file; a page never gets a viewer of its own.
- Link preview images are drawn by the rendering service, since social sites run no page scripts, and are stored. An image a visitor saves is drawn in the browser, like the chart image, and is never stored on a server. The card download is still drawn by the service, unstored, until it moves to the browser.
- Browser-drawn images share their tools (loading pictures for a canvas, fitting and wrapping text, the page's theme colours, the wordmark, saving the file): the second image that needs one moves it out of `chart-image.ts` into a shared module instead of copying it. Each image keeps its own layout.
- Whatever loads an asset shows a loading state, and a loading state never holds content back: a cached picture shows at once, without a flash of its hint and without waiting for scripts. Test both, on a slow network and with a warm cache, before calling a page done (see "Loading, empty and error states" in CONTRIBUTING.md).
- Every element that loads data or pictures after the page appears (a page, a panel, a dialog, suggestions, "load more", a movie, WebGL, an avatar, an icon) needs a loading, an empty (where it can be empty) and an error state, in light and dark, checked at 390px and 1440px. A design without them is not finished, and a review checks them with a delayed and a failing network (see "Loading, empty and error states" in CONTRIBUTING.md).

## Infrastructure

- Public hostnames are first-level subdomains only (`<name>.holodori.net`), never deeper ones such as `x.tpe.holodori.net`: Cloudflare's universal certificate covers one level.
- The K3s host (tpe) has little memory and serves production: run builds, image builds and other heavy work on Hangar or in CI, not on tpe.
- This repository is public. Never put IP addresses, internal hostnames, cloud project ids, private repository names or personal email addresses in repository files, commit metadata (use a GitHub noreply address), or PR and issue text. Deployment values come from configuration, Kubernetes Secrets, or Actions secrets and variables (the `GITOPS_REPOSITORY` secret, for example), set where the code is deployed.
- Requests to the game API that need a login use the single game account, and only through the egress path described in `docs/architecture.md`; the game API rejects Hangar's addresses.

## Errors and logs

- Let errors propagate. Catch only in the layer that can add context, translate meaning, degrade, or decide whether to continue; remove try/catch blocks that only rethrow.
- Partial failures must show up in the return value or in the data (for example the step status in a run record); never swallow them.
- Log in structured form only (`log` from `@holodori/core`). Never log tokens, credentials or personal data.
- Secret values are never read, printed, pasted or committed. They live in Sealed Secrets in the GitOps repository and in the Hangar secret file share; container specs and commands refer to them by name only.

## Verification

- While developing, run the affected tests first: `corepack pnpm test:related`.
- Before delivering, run `corepack pnpm check`; it must pass.
- For website changes, also run `corepack pnpm layout` and review its screenshots against the design with the checklist in CONTRIBUTING.md; after deploy, check the live site again.
- When something fails, tell apart failures caused by your change from ones that already existed, and say which in the report.
- Never disable rules, add ignores or skip tests to make checks pass.
- Tests do not use the network: external systems (game API, S3, GitHub, Cloudflare) are replaced with fakes or local dependencies.

## Commits and PRs

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
- Put related tests and documentation in the same commit as the code.
- Commits, PR descriptions, comments and documentation carry no AI attribution: no `Co-Authored-By` trailers for AI tools, no "Generated with" footers, and no links to AI chat projects, threads or sessions. After creating or editing a PR, read its description back and remove any such lines that tooling added.
- Screenshots are never committed, to any branch. Review screenshots come from the CI `web-layout` artifact (see CONTRIBUTING.md).
- When commitlint rejects a message, fix the message; never bypass it with `--no-verify`.
- Review the full diff before committing.
- Always open a PR; never push directly to `main`. Merge only after CI is green and `corepack pnpm check` passes: fetch `origin/main`, rebase and rerun the check if there are new commits, then merge with `gh pr merge <N> --rebase --match-head-commit <head SHA>` so no merge commit is created.

## Reporting

- State what changed, which checks ran and their results, and what is still unfinished.
- Distinguish "written", "tested" and "merged"; after a merge, include the HEAD SHA of `main`.
