# The `orchestrator` image: the scheduler (`orchestrator orchestrate`) and the
# render deploy hook (`orchestrator deploy-container`). It is built on the
# tools' `contract` image of the commit in tools.sha, which brings the tools'
# `hd` CLI (run as child processes for the private steps), the Hangar CLI and
# goopdl. Build from the repository root, with a user npmrc that can read
# GitHub Packages:
# docker build --secret id=npmrc,src=$HOME/.npmrc \
#   --build-arg TOOLS_SHA=$(cat tools.sha) -f packages/orchestrator/Dockerfile .
# The build stage runs on the build machine's own architecture, once for every
# target platform: its output is JavaScript only, which the last line checks.
ARG TOOLS_SHA
FROM --platform=$BUILDPLATFORM node:24-slim AS build
# Node images from 25 on come without Corepack.
RUN npm install -g corepack@0.37.0 && corepack enable
ENV CI=true
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
# Only the lockfile decides this layer, so it stays cached until dependencies change.
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    pnpm fetch
# Only the files this image builds from: a change anywhere else in the
# repository leaves the layers below cached.
COPY tsconfig.json tsconfig.package.json ./
COPY scripts/install-git-hooks.mjs scripts/
COPY packages/core packages/core
COPY packages/game-data packages/game-data
COPY packages/og packages/og
COPY packages/orchestrator packages/orchestrator
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    pnpm install --frozen-lockfile --offline --filter '@holodori/orchestrator...' \
 && pnpm exec tsc -b packages/orchestrator/tsconfig.build.json \
 && pnpm --filter @holodori/orchestrator deploy --prod /out \
 && rm -rf /out/src /out/test /out/tsconfig*.json /out/Dockerfile \
 && test -f /out/dist/main.js \
 && ! find /out -name '*.node' | grep .

FROM ghcr.io/holodori-net/holodori-contract:${TOOLS_SHA}
# The tools' image keeps its own GIT_SHA: `hd probe` names the tools' job
# images with it. This image's own commit is IMAGE_TAG, set by the CronJob.
ARG PLATFORM_SHA=dev
ENV PLATFORM_SHA=$PLATFORM_SHA \
    TOOLS_CLI=/app/dist/main.js
COPY --from=build /out /platform
WORKDIR /platform
ENTRYPOINT ["node", "--conditions=production", "--env-file-if-exists=/secrets/env", "dist/main.js"]
