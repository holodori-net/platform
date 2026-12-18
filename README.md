# holodori platform

Unofficial hololive Dreams database and community — https://www.holodori.net

One pnpm monorepo for the website, API, image renderer, data build and the pipeline scheduler.
The pipeline tools that read the game itself are private; their images are built here
(see [CONTRIBUTING.md](CONTRIBUTING.md#the-tools-images)). The design is in
[docs/architecture.md](docs/architecture.md); screen designs are in [docs/design/](docs/design/).

## Layout

| Path                    | What                                                    |
| ----------------------- | ------------------------------------------------------- |
| `apps/web`              | Nuxt website (`www.holodori.net`)                       |
| `apps/api`              | Hono API (`api.holodori.net/api/v1`)                    |
| `apps/render`           | OG and share image renderer                             |
| `packages/core`         | Shared config, logging, S3 and run records              |
| `packages/game-data`    | The data build and the data model the API and site read |
| `packages/og`           | OG image layouts                                        |
| `packages/ui`           | Shared UI components                                    |
| `packages/orchestrator` | The pipeline scheduler (a K3s CronJob) and deploy hooks |

## Develop

Requires Node 24 and pnpm through Corepack. See [CONTRIBUTING.md](CONTRIBUTING.md) for checks,
commits and tests, and [AGENTS.md](AGENTS.md) for the development rules.

```sh
corepack pnpm install
corepack pnpm --filter @holodori/api dev
corepack pnpm check
```

## Deploy

Merging to `main` builds images to `ghcr.io/holodori-net/holodori-<service>`, then pins the
new tag in the private GitOps repository (`apps/holodori/`), which Argo CD
syncs to the K3s cluster.
